import {randomUUID} from "node:crypto";
import pg from "pg";
import type {PoolClient} from "pg";
import type {InboundMessage,InboxStore} from "./gateway.ts";
import type {BatchClaim,ClaimResult,DurableInboxQueue,Finalization,QueueMessage} from "./processor.ts";

async function inTransaction<T>(pool:pg.Pool,run:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const result=await run(client);
  await client.query("COMMIT");
  return result;
 }catch(error){
  await client.query("ROLLBACK").catch(()=>undefined);
  throw error;
 }finally{client.release();}
}

export class PostgresInbox implements InboxStore{
 private readonly pool:pg.Pool;
 constructor(pool:pg.Pool){this.pool=pool;}
 async insert(message:InboundMessage):Promise<"created"|"duplicate">{
  // Cursor and inbox row must commit together. A worker locks the cursor
  // before choosing a batch, so a concurrent inbound cannot break the quiet
  // window or be silently added to a batch already being processed.
  return inTransaction(this.pool,async client=>{
   const response=await client.query<{id:string}>(
    `INSERT INTO sofia_inbox
     (organization_id,instance_id,incoming_id,contact_key,body,
      source_timestamp,received_at,status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')
     ON CONFLICT (instance_id,incoming_id) DO NOTHING
     RETURNING id`,
    [message.organizationId,message.instanceId,message.incomingId,message.contactKey,
     message.text,message.sourceTimestamp,message.receivedAt]
   );
   if(response.rowCount!==1)return "duplicate";
   await client.query(
    `INSERT INTO sofia_contact_cursor
      (organization_id,instance_id,contact_key,last_received_at)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (instance_id,contact_key) DO UPDATE SET
      last_received_at=GREATEST(
       sofia_contact_cursor.last_received_at,EXCLUDED.last_received_at
      ),updated_at=NOW()`,
    [message.organizationId,message.instanceId,message.contactKey,message.receivedAt]
   );
   return "created";
  });
 }
}

type CursorRow={organization_id:string;instance_id:string;contact_key:string};
type InboxRow={
 id:string;incoming_id:string;body:string;source_timestamp:string;
 received_at:Date|string;
};
export class PostgresDurableInboxQueue implements DurableInboxQueue{
 private readonly pool:pg.Pool;
 constructor(pool:pg.Pool){this.pool=pool;}
 async claimReady(quietMs:number,maxBatch:number):Promise<ClaimResult>{
  if(!Number.isInteger(quietMs)||quietMs<1000||quietMs>120000||
   !Number.isInteger(maxBatch)||maxBatch<1||maxBatch>30)throw Error("INVALID_CLAIM_LIMITS");
  return inTransaction(this.pool,async client=>{
   // SELECT FOR UPDATE SKIP LOCKED serializes competing worker instances for
   // the same contact. A stalled process must never have its lease stolen.
   const candidate=await client.query<CursorRow>(
    `SELECT c.organization_id,c.instance_id,c.contact_key
     FROM sofia_contact_cursor c
     WHERE c.last_received_at <= NOW() - ($1::integer * INTERVAL '1 millisecond')
       AND EXISTS (
        SELECT 1 FROM sofia_inbox i WHERE i.instance_id=c.instance_id
         AND i.contact_key=c.contact_key AND i.organization_id=c.organization_id
         AND i.status='pending'
       )
       AND NOT EXISTS (
        SELECT 1 FROM sofia_inbox blocked WHERE blocked.instance_id=c.instance_id
         AND blocked.contact_key=c.contact_key AND blocked.organization_id=c.organization_id
         AND blocked.status IN ('processing','uncertain','failed')
       )
     ORDER BY c.last_received_at,c.instance_id,c.contact_key
     FOR UPDATE OF c SKIP LOCKED LIMIT 1`,[quietMs]
   );
   const target=candidate.rows[0];
   if(!target)return {kind:"none"};
   const pending=await client.query<InboxRow>(
    `SELECT id,incoming_id,body,source_timestamp,received_at
     FROM sofia_inbox WHERE organization_id=$1 AND instance_id=$2
       AND contact_key=$3 AND status='pending'
     ORDER BY source_timestamp,received_at,id FOR UPDATE
     LIMIT $4`,
    [target.organization_id,target.instance_id,target.contact_key,maxBatch+1]
   );
   if(pending.rows.length===0)return {kind:"none"};
   if(pending.rows.length>maxBatch){
    // A burst beyond the safe cap requires an operator. Do not split an
    // ambiguous long confirmation into multiple automatic order turns.
    await client.query(
     `UPDATE sofia_inbox SET status='uncertain',reason_code='BATCH_TOO_LARGE',
       finished_at=NOW() WHERE organization_id=$1 AND instance_id=$2
       AND contact_key=$3 AND status='pending'`,
     [target.organization_id,target.instance_id,target.contact_key]
    );
    return {kind:"quarantined",reason:"BATCH_TOO_LARGE"};
   }
   const claimToken=randomUUID();
   const ids=pending.rows.map(row=>row.id);
   const changed=await client.query<{id:string}>(
    `UPDATE sofia_inbox SET status='processing',
      claimed_at=NOW(),claim_token=$1
     WHERE organization_id=$2 AND instance_id=$3 AND contact_key=$4
       AND status='pending' AND id=ANY($5::bigint[]) RETURNING id`,
    [claimToken,target.organization_id,target.instance_id,target.contact_key,ids]
   );
   if(changed.rowCount!==ids.length)throw Error("CLAIM_CONFLICT");
   const messages:QueueMessage[]=pending.rows.map(row=>({
    id:String(row.id),incomingId:row.incoming_id,text:row.body,
    sourceTimestamp:Number(row.source_timestamp),
    receivedAt:new Date(row.received_at).toISOString()
   }));
   const batch:BatchClaim={
    claimToken,organizationId:target.organization_id,
    instanceId:target.instance_id,contactKey:target.contact_key,messages
   };
   return {kind:"claimed",batch};
  });
 }
 async finalize(batch:BatchClaim,status:Finalization,reason:string):Promise<void>{
  const ids=batch.messages.map(row=>row.id);
  if(!batch.claimToken||!ids.length||
   !["processed","uncertain"].includes(status)||
   !/^[A-Za-z0-9_.:-]{1,120}$/.test(reason))throw Error("INVALID_FINALIZATION");
  await inTransaction(this.pool,async client=>{
   const completed=await client.query<{id:string}>(
    `UPDATE sofia_inbox SET status=$1,finished_at=NOW(),reason_code=$2
     WHERE organization_id=$3 AND instance_id=$4 AND contact_key=$5
      AND claim_token=$6 AND status='processing'
      AND id=ANY($7::bigint[]) RETURNING id`,
    [status,reason,batch.organizationId,batch.instanceId,batch.contactKey,
     batch.claimToken,ids]
   );
   // Roll back a partially applied finalization instead of silently losing
   // the ability to audit what was sent or created by the external engine.
   if(completed.rowCount!==ids.length)throw Error("FINALIZATION_CONFLICT");
  });
 }
}

export function createPool(connectionString:string):pg.Pool{
 if(!connectionString)throw Error("DATABASE_URL_REQUIRED");
 return new pg.Pool({connectionString,max:10,connectionTimeoutMillis:5000,
  idleTimeoutMillis:30000});
}

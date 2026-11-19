import pg from "pg";
import type {InboundMessage,InboxStore} from "./gateway.ts";

export class PostgresInbox implements InboxStore{
 constructor(private readonly pool:pg.Pool){}
 async insert(message:InboundMessage):Promise<"created"|"duplicate">{
  const response=await this.pool.query(
   `INSERT INTO sofia_inbox
    (organization_id,instance_id,incoming_id,contact_key,body,
     source_timestamp,received_at,status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')
    ON CONFLICT (instance_id,incoming_id) DO NOTHING
    RETURNING id`,
   [message.organizationId,message.instanceId,message.incomingId,message.contactKey,
    message.text,message.sourceTimestamp,message.receivedAt]
  );
  return response.rowCount===1?"created":"duplicate";
 }
}
export function createPool(connectionString:string):pg.Pool{
 if(!connectionString)throw Error("DATABASE_URL_REQUIRED");
 return new pg.Pool({connectionString,max:10,connectionTimeoutMillis:5000,
  idleTimeoutMillis:30000});
}

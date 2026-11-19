import test,{before,after,beforeEach} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createPool,PostgresInbox,PostgresDurableInboxQueue} from "../services/sofia-bridge/src/postgres.ts";

const databaseUrl=process.env.SOFIA_TEST_DATABASE_URL;
const isDedicatedTestDB=typeof databaseUrl==="string"&&
 new URL(databaseUrl).pathname==="/sofia_test";

if(!isDedicatedTestDB){
 test("PostgreSQL external queue integration (dedicated CI database required)",{skip:true},()=>{});
}else{
 const pool=createPool(databaseUrl);
 const inbox=new PostgresInbox(pool),queue=new PostgresDurableInboxQueue(pool);
 const event=(id,contact="5511999999999@s.whatsapp.net",org="tenant-A",ageMs=12000)=>({
  organizationId:org,instanceId:org==="tenant-A"?"inst-A":"inst-B",
  incomingId:id,contactKey:contact,text:"mensagem "+id,
  sourceTimestamp:Date.now()-ageMs,
  receivedAt:new Date(Date.now()-ageMs).toISOString()
 });
 before(async()=>{
  await pool.query(fs.readFileSync("services/sofia-bridge/sql/001_inbox.sql","utf8"));
  await pool.query(fs.readFileSync("services/sofia-bridge/sql/002_durable_worker.sql","utf8"));
 });
 beforeEach(async()=>{
  // This connection is intentionally constrained to /sofia_test.
  await pool.query("TRUNCATE sofia_inbox,sofia_contact_cursor RESTART IDENTITY");
 });
 after(async()=>{await pool.end();});
 test("ack de webhook implica inbox e cursor persistidos no mesmo banco",async()=>{
  const message=event("a1");
  assert.equal(await inbox.insert(message),"created");
  assert.equal(await inbox.insert(message),"duplicate");
  const rows=await pool.query("SELECT id,status FROM sofia_inbox");
  const cursor=await pool.query("SELECT instance_id,contact_key FROM sofia_contact_cursor");
  assert.equal(rows.rowCount,1);
  assert.equal(rows.rows[0].status,"pending");
  assert.equal(cursor.rowCount,1);
  assert.equal(cursor.rows[0].instance_id,"inst-A");
 });
 test("duas instâncias de worker concorrentes nunca reivindicam o mesmo contato",async()=>{
  assert.equal(await inbox.insert(event("a1")),"created");
  assert.equal(await inbox.insert(event("a2")),"created");
  const [first,second]=await Promise.all([queue.claimReady(3200,15),queue.claimReady(3200,15)]);
  assert.deepEqual([first.kind,second.kind].sort(),["claimed","none"]);
  const batch=first.kind==="claimed"?first.batch:second.batch;
  assert.equal(batch.messages.length,2);
  assert.deepEqual(batch.messages.map(m=>m.incomingId),["a1","a2"]);
  const statuses=await pool.query("SELECT status,claim_token FROM sofia_inbox ORDER BY id");
  assert.ok(statuses.rows.every(r=>r.status==="processing"));
  assert.ok(statuses.rows.every(r=>r.claim_token===batch.claimToken));
  assert.equal((await queue.claimReady(3200,15)).kind,"none");
 });
 test("mensagem nova durante processamento fica pendente sem reexecutar a anterior",async()=>{
  await inbox.insert(event("a1"));
  const first=await queue.claimReady(3200,15);
  assert.equal(first.kind,"claimed");
  await inbox.insert(event("a2"));
  assert.equal((await queue.claimReady(3200,15)).kind,"none");
  await queue.finalize(first.batch,"processed","receipt-verified-0001");
  const second=await queue.claimReady(3200,15);
  assert.equal(second.kind,"claimed");
  assert.deepEqual(second.batch.messages.map(m=>m.incomingId),["a2"]);
 });
 test("lote com efeito incerto bloqueia novos lotes até reconciliação",async()=>{
  await inbox.insert(event("a1"));
  const batch=await queue.claimReady(3200,15);
  assert.equal(batch.kind,"claimed");
  await queue.finalize(batch.batch,"uncertain","PROVIDER_UNCONFIRMED");
  await inbox.insert(event("a2"));
  assert.equal((await queue.claimReady(3200,15)).kind,"none");
  const rows=await pool.query("SELECT status,reason_code FROM sofia_inbox ORDER BY id");
  assert.deepEqual(rows.rows.map(r=>r.status),["uncertain","pending"]);
  assert.equal(rows.rows[0].reason_code,"PROVIDER_UNCONFIRMED");
 });
 test("tentativa de finalizar token diferente não conclui nem altera o registro",async()=>{
  await inbox.insert(event("a1"));
  const claimed=await queue.claimReady(3200,15);
  assert.equal(claimed.kind,"claimed");
  await assert.rejects(queue.finalize({...claimed.batch,claimToken:"00000000-0000-4000-8000-000000000000"},
   "processed","receipt-verified-0001"),/FINALIZATION_CONFLICT/);
  const row=await pool.query("SELECT status FROM sofia_inbox");
  assert.equal(row.rows[0].status,"processing");
 });
 test("organizações distintas não compartilham cursor, mensagens nem claims",async()=>{
  await inbox.insert(event("a1","5511999999999@s.whatsapp.net","tenant-A"));
  await inbox.insert(event("b1","5511999999999@s.whatsapp.net","tenant-B"));
  const a=await queue.claimReady(3200,15);
  const b=await queue.claimReady(3200,15);
  assert.equal(a.kind,"claimed");assert.equal(b.kind,"claimed");
  assert.notEqual(a.batch.instanceId,b.batch.instanceId);
  assert.notEqual(a.batch.organizationId,b.batch.organizationId);
  assert.notEqual(a.batch.claimToken,b.batch.claimToken);
 });
 test("burst maior que limite é colocado em revisão, sem processar parcialmente",async()=>{
  for(let i=0;i<16;i++)await inbox.insert(event("burst-"+i));
  const claimed=await queue.claimReady(3200,15);
  assert.deepEqual(claimed,{kind:"quarantined",reason:"BATCH_TOO_LARGE"});
  const rows=await pool.query("SELECT status,reason_code FROM sofia_inbox");
  assert.equal(rows.rowCount,16);
  assert.ok(rows.rows.every(r=>r.status==="uncertain"&&r.reason_code==="BATCH_TOO_LARGE"));
  assert.equal((await queue.claimReady(3200,15)).kind,"none");
 });
}

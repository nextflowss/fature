import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {processNextBatch,INBOX_QUIET_MS,INBOX_MAX_BATCH} from "../services/sofia-bridge/src/processor.ts";
import {PostgresInbox,PostgresDurableInboxQueue} from "../services/sofia-bridge/src/postgres.ts";

const sample={
 claimToken:"token-not-used-in-production",organizationId:"tenant-A",
 instanceId:"store-A",contactKey:"5511999999999@s.whatsapp.net",
 messages:[
  {id:"1",incomingId:"wa-1",text:"meu pedido",sourceTimestamp:100,receivedAt:"2026-11-19T12:00:00.000Z"},
  {id:"2",incomingId:"wa-2",text:"é retirada",sourceTimestamp:101,receivedAt:"2026-11-19T12:00:00.800Z"}
 ]
};
function queueFixture(next={kind:"claimed",batch:sample}){
 const done=[];let claims=0;
 const q={claimReady:async(qt,max)=>{
  assert.equal(qt,INBOX_QUIET_MS);
  assert.equal(max,INBOX_MAX_BATCH);
  claims++;
  return claims===1?next:{kind:"none"};
 },finalize:async(batch,status,reason)=>{done.push({batch,status,reason});}};
 return {q,done,count:()=>claims};
}
test("fila vazia nunca chama IA, envio ou checkout",async()=>{
 const h=queueFixture({kind:"none"});
 const out=await processNextBatch(h.q,{process:async()=>{throw Error("SHOULD_NOT_RUN");}});
 assert.deepEqual(out,{kind:"idle"});
 assert.equal(h.done.length,0);
});
test("agrupamento preserva mensagens e somente comprovação de commit permite concluir",async()=>{
 const h=queueFixture();let visited=[];
 const engine={process:async(batch)=>{
  visited=batch.messages.map(m=>m.text);
  return {kind:"committed",receiptId:"receipt-EXTERNAL-42"};
 }};
 const out=await processNextBatch(h.q,engine);
 assert.deepEqual(visited,["meu pedido","é retirada"]);
 assert.deepEqual(out,{kind:"processed",count:2});
 assert.equal(h.done.length,1);
 assert.equal(h.done[0].status,"processed");
 assert.equal(h.done[0].reason,"receipt-EXTERNAL-42");
});
test("sem comprovante válido o processador exige revisão e não confirma entrega",async()=>{
 for(const receiptId of ["", "invalido espaco", "x"]){
  const h=queueFixture();
  const out=await processNextBatch(h.q,{process:async()=>({kind:"committed",receiptId})});
  assert.deepEqual(out,{kind:"review_required",reason:"COMMIT_EVIDENCE_MISSING",count:2});
  assert.equal(h.done[0].status,"uncertain");
 }
});
test("falha de IA ou provedor é incerta e não gera segunda chamada",async()=>{
 const h=queueFixture();let attempts=0;
 const outcome=await processNextBatch(h.q,{process:async()=>{
  attempts++;throw Error("PROVIDER_TIMEOUT: secret-not-to-log");
 }});
 assert.deepEqual(outcome,{kind:"review_required",reason:"ENGINE_EXCEPTION",count:2});
 assert.equal(attempts,1);
 assert.equal(h.done[0].status,"uncertain");
 assert.equal(h.done[0].reason,"ENGINE_EXCEPTION");
});
test("pedido não confirmado mantém lote em revisão sem repetir checkout",async()=>{
 const h=queueFixture();
 const outcome=await processNextBatch(h.q,{process:async()=>({
  kind:"needs_review",reason:"ORDER_UNCONFIRMED"
 })});
 assert.equal(outcome.kind,"review_required");
 assert.equal(outcome.reason,"ORDER_UNCONFIRMED");
 assert.equal(h.done[0].status,"uncertain");
});
test("falha ao persistir a confirmação nunca é tratada como sucesso",async()=>{
 const h=queueFixture();
 h.q.finalize=async()=>{throw Error("DB_UNAVAILABLE");};
 await assert.rejects(
  processNextBatch(h.q,{process:async()=>({kind:"committed",receiptId:"receipt-EXTERNAL-42"})}),
  /DB_UNAVAILABLE/
 );
 assert.equal(h.done.length,0);
});
test("lote acima da capacidade vira quarentena antes de executar qualquer efeito",async()=>{
 const h=queueFixture({kind:"quarantined",reason:"BATCH_TOO_LARGE"});
 const out=await processNextBatch(h.q,{process:async()=>{throw Error("NEVER_CALLED");}});
 assert.deepEqual(out,{kind:"quarantined",reason:"BATCH_TOO_LARGE"});
 assert.equal(h.done.length,0);
});
test("claim com token ausente não executa nenhuma ação",async()=>{
 const h=queueFixture({kind:"claimed",batch:{...sample,claimToken:""}});
 await assert.rejects(processNextBatch(h.q,{process:async()=>{throw Error("NEVER_CALLED");}}),/INVALID_INBOX_CLAIM/);
 assert.equal(h.done.length,0);
});
function sqlFake(responder){
 const history=[];
 const client={query:async(query,values=[])=>{
  history.push({query:String(query),values});
  return responder(String(query),values,history);
 },release:()=>{history.push({query:"RELEASE",values:[]});}};
 return {pool:{connect:async()=>client},history};
}
const sqlResult=(rowCount=0,rows=[])=>({rowCount,rows});
test("inserção e cursor por contato confirmam juntos e no mesmo BEGIN/COMMIT",async()=>{
 const h=sqlFake(query=>{
  if(query.includes("INSERT INTO sofia_inbox"))return sqlResult(1,[{id:"1"}]);
  return sqlResult();
 });
 const writer=new PostgresInbox(h.pool);
 const result=await writer.insert({organizationId:"tenant-A",instanceId:"store-A",
  incomingId:"m1",contactKey:"contact-A",text:"pix",sourceTimestamp:1,
  receivedAt:"2026-11-19T12:00:00.000Z"});
 assert.equal(result,"created");
 const sequence=h.history.map(v=>v.query.trim().split(/\s+/)[0]);
 assert.deepEqual(sequence,["BEGIN","INSERT","INSERT","COMMIT","RELEASE"]);
 assert.match(h.history[2].query,/INSERT INTO sofia_contact_cursor/);
 assert.match(h.history[2].query,/GREATEST/);
 assert.ok(h.history[1].values.includes("tenant-A"));
});
test("webhook duplicado não atualiza janela de silêncio do contato",async()=>{
 const h=sqlFake(query=>query.includes("INSERT INTO sofia_inbox")?sqlResult(0):sqlResult());
 const result=await new PostgresInbox(h.pool).insert({organizationId:"tenant-A",instanceId:"store-A",
  incomingId:"m1",contactKey:"contact-A",text:"pix",sourceTimestamp:1,
  receivedAt:"2026-11-19T12:00:00.000Z"});
 assert.equal(result,"duplicate");
 assert.equal(h.history.filter(x=>x.query.includes("sofia_contact_cursor")).length,0);
 assert.ok(h.history.some(x=>x.query==="COMMIT"));
});
test("falha ao atualizar cursor faz ROLLBACK e impede ACK do webhook",async()=>{
 const h=sqlFake(query=>{
  if(query.includes("INSERT INTO sofia_inbox"))return sqlResult(1,[{id:"1"}]);
  if(query.includes("INSERT INTO sofia_contact_cursor"))throw Error("CURSOR_STORE_UNAVAILABLE");
  return sqlResult();
 });
 await assert.rejects(new PostgresInbox(h.pool).insert({organizationId:"tenant-A",
  instanceId:"store-A",incomingId:"m1",contactKey:"contact-A",text:"pix",sourceTimestamp:1,
  receivedAt:"2026-11-19T12:00:00.000Z"}),/CURSOR_STORE_UNAVAILABLE/);
 assert.ok(h.history.some(x=>x.query==="ROLLBACK"));
 assert.ok(!h.history.some(x=>x.query==="COMMIT"));
});
test("claims usam SKIP LOCKED, ordem do provedor e token único persistido",async()=>{
 const h=sqlFake(query=>{
  if(query.includes("FROM sofia_contact_cursor c"))return sqlResult(1,[{
   organization_id:"tenant-A",instance_id:"store-A",contact_key:"contact-A"
  }]);
  if(query.includes("SELECT id,incoming_id"))return sqlResult(2,[
   {id:"1",incoming_id:"m1",body:"suco",source_timestamp:"10",received_at:"2026-11-19T12:00:00Z"},
   {id:"2",incoming_id:"m2",body:"sem leite",source_timestamp:"11",received_at:"2026-11-19T12:00:00Z"}
  ]);
  if(query.includes("UPDATE sofia_inbox SET status='processing'"))
   return sqlResult(2,[{id:"1"},{id:"2"}]);
  return sqlResult();
 });
 const result=await new PostgresDurableInboxQueue(h.pool).claimReady(3200,15);
 assert.equal(result.kind,"claimed");
 assert.equal(result.batch.messages.length,2);
 assert.equal(result.batch.organizationId,"tenant-A");
 assert.match(result.batch.claimToken,/^[0-9a-f-]{36}$/);
 assert.match(h.history.find(x=>x.query.includes("FROM sofia_contact_cursor c")).query,/FOR UPDATE OF c SKIP LOCKED/);
 assert.match(h.history.find(x=>x.query.includes("SELECT id,incoming_id")).query,/ORDER BY source_timestamp,received_at,id/);
 assert.match(h.history.find(x=>x.query.includes("FROM sofia_contact_cursor c")).query,/status IN \('processing','uncertain','failed'\)/);
 assert.ok(h.history.some(x=>x.query==="COMMIT"));
});
test("burst maior que quinze é isolado antes de qualquer processamento",async()=>{
 const h=sqlFake(query=>{
  if(query.includes("FROM sofia_contact_cursor c"))return sqlResult(1,[{
   organization_id:"tenant-A",instance_id:"store-A",contact_key:"contact-A"
  }]);
  if(query.includes("SELECT id,incoming_id"))return sqlResult(16,
   Array.from({length:16},(_,i)=>({id:String(i+1),incoming_id:"m"+i,body:"oi",
    source_timestamp:String(i),received_at:"2026-11-19T12:00:00Z"})));
  return sqlResult();
 });
 const result=await new PostgresDurableInboxQueue(h.pool).claimReady(3200,15);
 assert.deepEqual(result,{kind:"quarantined",reason:"BATCH_TOO_LARGE"});
 assert.ok(h.history.some(x=>x.query.includes("SET status='uncertain'")));
 assert.ok(!h.history.some(x=>x.query.includes("SET status='processing'")));
});
test("finalização parcialmente divergente faz rollback, não libera conversa",async()=>{
 const h=sqlFake(query=>query.includes("UPDATE sofia_inbox")?
  sqlResult(1,[{id:"1"}]):sqlResult());
 await assert.rejects(new PostgresDurableInboxQueue(h.pool).finalize(
  sample,"processed","receipt-EXTERNAL-42"
 ),/FINALIZATION_CONFLICT/);
 assert.ok(h.history.some(x=>x.query==="ROLLBACK"));
 assert.ok(!h.history.some(x=>x.query==="COMMIT"));
});
test("serviço HTTP não liga worker/checkout antes de integração homologada",()=>{
 const src=fs.readFileSync("services/sofia-bridge/src/server.ts","utf8");
 assert.doesNotMatch(src,/processNextBatch|createNativeOrder|sendUazapiText\(/);
 const processor=fs.readFileSync("services/sofia-bridge/src/processor.ts","utf8");
 assert.doesNotMatch(processor,/@base44\/sdk|\.functions\.invoke|\.integrations\./);
 const migration=fs.readFileSync("services/sofia-bridge/sql/002_durable_worker.sql","utf8");
 assert.match(migration,/CREATE TABLE IF NOT EXISTS sofia_contact_cursor/);
 assert.match(migration,/PRIMARY KEY\(instance_id,contact_key\)/);
 assert.match(migration,/claim_token UUID/);
 assert.doesNotMatch(migration,/DROP TABLE|TRUNCATE|DELETE FROM/);
});

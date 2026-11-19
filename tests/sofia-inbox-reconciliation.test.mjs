import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {drainWhatsAppInbox} from "../base44/functions/nexWhatsAppCommerce/whatsappInboxWorker.mjs";
import {
 INBOX_RECONCILIATION_REQUIRED,STALE_PROCESSING_CODE,
 staleProcessingLease,summarizeInboxHealth,classifyInboxError
} from "../base44/functions/nexWhatsAppCommerce/inboxRecoveryModel.mjs";

const NOW=Date.parse("2026-11-19T02:28:00.000Z");
const at=diff=>new Date(NOW-diff).toISOString();
const scope={organization_id:"tenant-test",contact_key:"customer@example.whatsapp"};
const row=(id,body,status="pending",age=10000)=>({
 ...scope,id,incoming_id:id,body,received_at:at(age),
 source_timestamp:NOW-age,updated_date:"v1",status,
 customer_label:"Pessoa Cliente",contact_phone:"5598999988888"
});
function fixture(records){
 let writes=0,deliveries=0,turns=0;
 const match=(data,query)=>Object.entries(query||{}).every(([key,value])=>
  value&&typeof value==="object"&&Array.isArray(value.$in)?
   value.$in.includes(data[key]):data[key]===value
 );
 const svc={
  NexWhatsAppInbox:{
   filter:async(q,{limit=100}={})=>records.filter(r=>match(r,q)).slice(0,limit),
   updateMany:async(q,op)=>{
    const target=records.find(r=>match(r,q));
    if(!target)return {updated:0};
    writes++;Object.assign(target,structuredClone(op.$set||{}),{updated_date:"v"+(writes+1)});
    return {updated:1};
   }
  },
  NexWhatsAppTypingState:{filter:async()=>[]}
 };
 const options={organizationId:scope.organization_id,contactKey:scope.contact_key,
  clock:()=>NOW,sleep:async()=>{throw Error("Unexpected wait");},
  runBatch:async batch=>{turns++;return {reply:batch.map(r=>r.body).join(" "),sessionId:"session-1"};},
  deliver:async()=>{deliveries++;}
 };
 return {svc,options,records,stats:()=>({writes,deliveries,turns})};
}
test("erros categorizados nao revelam tokens ou dados do cliente",()=>{
 assert.equal(classifyInboxError("Rate limit exceeded: entity_list 140"),"RATE_LIMIT");
 assert.equal(classifyInboxError("OPENAI_TIMEOUT"),"TIMEOUT");
 assert.equal(classifyInboxError("Provider send timeout"),"TIMEOUT");
 assert.equal(classifyInboxError("SESSION_VERSION_CONFLICT"),"CONCURRENCY");
 assert.equal(classifyInboxError("Bearer segredo qualquer"),"OTHER");
});
test("saude agregada mostra espera, falha e lease antigo sem conteudo privado",()=>{
 const pending=row("one","pix","pending",5000);
 const processing={...row("two","pedido sensivel","processing",1200000),
  processing_started_at:at(1200000)};
 const failed={...row("three","dados privados","failed",10000),
  last_error:INBOX_RECONCILIATION_REQUIRED,failure_class:"RATE_LIMIT"};
 assert.equal(staleProcessingLease(processing,NOW),true);
 assert.equal(staleProcessingLease({...processing,processing_started_at:at(5000)},NOW),false);
 const health=summarizeInboxHealth([pending,processing,failed],NOW);
 assert.deepEqual(health.counts,{pending:1,processing:1,failed:1,stale_processing:1});
 assert.deepEqual(health.error_groups,{RATE_LIMIT:1});
 assert.equal(health.oldest_pending_seconds,5);
 assert.doesNotMatch(JSON.stringify(health),/pix|sensivel|privados|5598/);
 assert.equal(STALE_PROCESSING_CODE,"STALE_PROCESSING_RECONCILIATION_REQUIRED");
});
test("lease processing antigo bloqueia novo lote sem repetir compra ou resposta",async()=>{
 const pending=row("new","PIX");
 const old={...row("old","CONFIRMAR","processing",1200000),processing_started_at:at(1200000)};
 const h=fixture([pending,old]);
 const out=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(out.status,"reconciliation_required");
 assert.equal(out.reason,"STALE_PROCESSING");
 assert.equal(pending.status,"pending");
 assert.equal(old.status,"processing");
 assert.deepEqual(h.stats(),{writes:0,deliveries:0,turns:0});
});
test("falha ambigua preserva a mensagem apenas para auditoria e impede replay",async()=>{
 const pending=row("confirm","CONFIRMAR");
 const h=fixture([pending]);
 h.options.runBatch=async()=>{throw Error("Rate limit exceeded: entity_list 140 requests");};
 const out=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(out.status,"reconciliation_required");
 assert.equal(out.failure_class,"RATE_LIMIT");
 assert.equal(pending.status,"failed");
 assert.equal(pending.body,"CONFIRMAR");
 assert.equal(pending.last_error,INBOX_RECONCILIATION_REQUIRED);
 assert.equal(pending.failure_class,"RATE_LIMIT");
 assert.equal(pending.customer_phone,"");
 assert.equal(pending.customer_label,"");
 h.records.push(row("new","pix"));
 h.options.runBatch=async()=>{throw Error("Forbidden replay");};
 const blocked=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(blocked.status,"reconciliation_required");
 assert.equal(blocked.reason,"UNRESOLVED_FAILED_MESSAGE");
 assert.equal(h.stats().deliveries,0);
 assert.equal(h.records[1].status,"pending");
});
test("falha ao enviar resposta nunca dispara segunda tentativa automatica",async()=>{
 const pending=row("order","confirmar");
 const h=fixture([pending]);
 h.options.deliver=async()=>{throw Error("provider send network timeout");};
 const first=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(first.status,"reconciliation_required");
 assert.equal(pending.status,"failed");
 assert.equal(pending.body,"confirmar");
 h.records.push(row("after","oi"));
 const second=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(second.status,"reconciliation_required");
 assert.equal(second.reason,"UNRESOLVED_FAILED_MESSAGE");
 assert.equal(h.stats().turns,1);
});
test("ack de envio sem persistencia vira incidente, nunca resposta duplicada",async()=>{
 const pending=row("one","sim");
 const h=fixture([pending]);
 const original=h.svc.NexWhatsAppInbox.updateMany;
 let count=0;
 h.svc.NexWhatsAppInbox.updateMany=async(...args)=>{
  count++;
  return count===1?original(...args):{updated:0};
 };
 const result=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(result.status,"reconciliation_required");
 assert.equal(result.reason,"DELIVERY_ACK_NOT_PERSISTED");
 assert.equal(h.stats().deliveries,1);
 assert.equal(pending.status,"processing");
});
test("diagnostico administrativo e legivel apenas por proprietario",()=>{
 const source=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const section=source.split("async function handleInboxHealth(body,b44){")[1]?.split("async function handleInboxDrain")[0];
 assert.ok(section);
 assert.match(section,/ownerAuthorized\(b44,user,org\)/);
 assert.match(section,/organization_id:org/);
 assert.match(section,/summarizeInboxHealth\(found\)/);
 assert.match(source,/body\.action==="inbox_health"/);
 assert.match(section,/return ok\(\{health:summarizeInboxHealth\(found\)/);
 assert.doesNotMatch(source.split("async function handleInboxDrain(body,b44){")[1].split("async function handleOrderStatusNotification")[0],/body:""/);
});
test("falha de outra organizacao nao bloqueia pedidos da loja atual",async()=>{
 const other={...row("old","CONFIRMAR","failed"),organization_id:"tenant-other",
  last_error:INBOX_RECONCILIATION_REQUIRED};
 const local=row("new","retirada");
 const h=fixture([other,local]);
 const outcome=await drainWhatsAppInbox(h.svc,h.options);
 assert.equal(outcome.status,"delivered");
 assert.equal(other.status,"failed");
 assert.equal(local.status,"processed");
 assert.equal(local.body,"");
 assert.equal(h.stats().deliveries,1);
});

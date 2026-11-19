import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {claimAsyncRecoveryAttempt,listAsyncRecoveryCandidates,asyncRecoveryStatus,
 ASYNC_RETRY_MIN_AGE_MS,ASYNC_RETRY_MAX_ATTEMPTS} from "../base44/functions/nexWhatsAppCommerce/asyncInboxRecovery.mjs";

const NOW=Date.parse("2026-11-19T13:00:00.000Z");
const iso=ms=>new Date(NOW-ms).toISOString();
const pending=(id,age=45000,rest={})=>({
 id,organization_id:"store-A",contact_key:"test@s.whatsapp.net",
 incoming_id:"UAZ-"+id,body:"CONFIRMAR",status:"pending",
 received_at:iso(age),updated_date:"v1",dispatch_mode:"workflow_test",
 dispatch_issued_at:iso(age),
 dispatch_attempt_count:0,...rest
});
const matches=(row,filter)=>Object.entries(filter).every(([k,v])=>
 v&&typeof v==="object"&&Array.isArray(v.$in)?v.$in.includes(row[k]):row[k]===v
);
const fixture=(arr=[pending("one")])=>{
 const records=arr.map(x=>({...x}));
 let writes=0,queries=0;
 const svc={NexWhatsAppInbox:{
  filter:async(filter,opts={})=>{queries++;
   return records.filter(x=>matches(x,filter)).slice(0,opts.limit||100);
  },
  updateMany:async(filter,patch)=>{
   const match=records.find(x=>matches(x,filter));
   if(!match)return {updated:0};
   writes++;Object.assign(match,patch.$set,{updated_date:"v"+(writes+1)});
   return {updated:1};
  }
 }};
 return {svc,records,stats:()=>({writes,queries})};
};
test("somente pending assinado com 30s completos e tentativas restantes eh elegivel",()=>{
 assert.equal(asyncRecoveryStatus(pending("early",ASYNC_RETRY_MIN_AGE_MS-1),NOW).reason,"WAIT_FOR_QUIET");
 assert.equal(asyncRecoveryStatus(pending("good",ASYNC_RETRY_MIN_AGE_MS),NOW).eligible,true);
 assert.equal(asyncRecoveryStatus(pending("over",45000,{dispatch_attempt_count:ASYNC_RETRY_MAX_ATTEMPTS}),NOW).reason,"MAX_ATTEMPTS_REACHED");
 assert.equal(asyncRecoveryStatus(pending("done",45000,{status:"processed"}),NOW).reason,"NOT_PENDING_ASYNC");
 assert.equal(asyncRecoveryStatus(pending("direct",45000,{dispatch_mode:"direct"}),NOW).reason,"NOT_PENDING_ASYNC");
});
test("assinatura expirada nao pode ser reutilizada pelo watchdog nem pelo operador",async()=>{
 const expired=pending("expired",11*60*1000);
 const h=fixture([expired]);
 assert.equal(asyncRecoveryStatus(expired,NOW).reason,"SIGNATURE_EXPIRED");
 assert.equal((await claimAsyncRecoveryAttempt(h.svc,expired,{now:NOW})).reason,"SIGNATURE_EXPIRED");
 assert.equal(h.stats().writes,0);
});
test("claim CAS registra tentativa antes de processar e nunca armazena resposta/pedido",async()=>{
 const h=fixture();
 const result=await claimAsyncRecoveryAttempt(h.svc,h.records[0],{now:NOW});
 assert.equal(result.allowed,true);
 assert.equal(result.attempts,1);
 assert.equal(h.records[0].dispatch_attempt_count,1);
 assert.equal(h.records[0].dispatch_last_attempt_at,iso(0));
 assert.equal(h.records[0].status,"pending");
 assert.equal(h.records[0].body,"CONFIRMAR");
 assert.equal(h.stats().writes,1);
});
test("duas invocacoes com a mesma versao nao reivindicam duas vezes",async()=>{
 const h=fixture();
 const snapshot={...h.records[0]};
 const results=await Promise.all([
  claimAsyncRecoveryAttempt(h.svc,snapshot,{now:NOW}),
  claimAsyncRecoveryAttempt(h.svc,snapshot,{now:NOW})
 ]);
 assert.equal(results.filter(x=>x.allowed).length,1);
 assert.equal(results.filter(x=>x.reason==="CONCURRENT_ATTEMPT").length,1);
 assert.equal(h.records[0].dispatch_attempt_count,1);
 assert.equal(h.stats().writes,1);
});
test("worker ativo impede o retry mesmo depois de longo atraso",async()=>{
 const h=fixture([pending("one"),pending("active",1800000,{
  status:"processing",processing_started_at:iso(1800000)
 })]);
 const result=await claimAsyncRecoveryAttempt(h.svc,h.records[0],{now:NOW,requireAge:true});
 assert.equal(result.reason,"PROCESSING_MAY_BE_ACTIVE");
 assert.equal(h.stats().writes,0);
});
test("incidente ambiguo impede retry e checkout duplicado",async()=>{
 const h=fixture([pending("one"),pending("fail",90000,{
  status:"failed",last_error:"INBOX_RECONCILIATION_REQUIRED"
 })]);
 const result=await claimAsyncRecoveryAttempt(h.svc,h.records[0],{now:NOW,requireAge:true});
 assert.equal(result.reason,"UNRESOLVED_FAILED_MESSAGE");
 assert.equal(h.stats().writes,0);
});
test("retomada respeita limite de tentativas mesmo que o workflow reexecute",async()=>{
 const h=fixture([pending("one",45000,{dispatch_attempt_count:ASYNC_RETRY_MAX_ATTEMPTS})]);
 const result=await claimAsyncRecoveryAttempt(h.svc,h.records[0],{now:NOW});
 assert.equal(result.reason,"MAX_ATTEMPTS_REACHED");
 assert.equal(h.stats().writes,0);
});
test("tentativa com status ou versao alterados falha de forma conservadora",async()=>{
 const h=fixture();
 const stale={...h.records[0]};
 h.records[0].status="processed";
 const result=await claimAsyncRecoveryAttempt(h.svc,stale,{now:NOW});
 assert.equal(result.reason,"CONCURRENT_ATTEMPT");
 assert.equal(h.stats().writes,0);
});
test("diagnostico administrativo limita por tenant e nao revela numero, corpo nem HMAC",async()=>{
 const h=fixture([
  pending("first",50000,{contact_key:"5598999999999@s.whatsapp.net",dispatch_proof:"secret-proof"}),
  pending("other",60000,{organization_id:"store-B",dispatch_proof:"do-not-show"}),
  pending("exhausted",200000,{dispatch_attempt_count:ASYNC_RETRY_MAX_ATTEMPTS})
 ]);
 const result=await listAsyncRecoveryCandidates(h.svc,"store-A",{now:NOW});
 assert.deepEqual(result.counts,{pending:2,eligible:1,exhausted:1});
 assert.deepEqual(result.candidates.map(r=>r.id),["first","exhausted"]);
 assert.doesNotMatch(JSON.stringify(result),/CONFIRMAR|5598999999999|secret-proof|do-not-show|store-B|test@s\.whatsapp/);
 assert.equal(result.sample_partial,false);
});
test("workflow de recuperacao usa disparo independente e duas janelas",()=>{
 const w=JSON.parse(fs.readFileSync("base44/workflows/Sofia - Rechecagem inbox assincrona (somente teste).jsonc","utf8"));
 assert.equal(w.trigger.config.entity_name,"NexWhatsAppInbox");
 assert.deepEqual(w.trigger.config.events,["create"]);
 assert.match(w.trigger.condition,/dispatch_mode == "workflow_test"/);
 assert.equal(w.definition.do[0].wait_for_primary.wait,"PT45S");
 assert.equal(w.definition.do[2].wait_second_check.wait,"PT2M");
 for(const index of [1,3]){
  const item=index===1?w.definition.do[index].retry_if_pending:w.definition.do[index].final_retry_if_pending;
  assert.equal(item.with.function_name,"nexWhatsAppCommerce");
  assert.equal(item.with.args.action,"process_inbox_async");
  assert.equal(item.with.args.retry,"watchdog");
  assert.equal(item.with.args.dispatch_proof,"${ .trigger.data.dispatch_proof }");
 }
});
test("API de recuperacao e painel somente test, com autenticacao por tenant",()=>{
 const entry=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const functionBody=entry.split("async function handleAsyncInboxDrain(body,b44){")[1]?.split("async function handleAsyncPendingHealth")[0];
 assert.ok(functionBody);
 assert.match(functionBody,/claimAsyncRecoveryAttempt/);
 assert.match(functionBody,/body.retry==="watchdog"/);
 assert.match(functionBody,/verifyAsyncDispatch/);
 assert.match(functionBody,/conn.automation_mode!=="test"/);
 const panelApi=entry.split("async function handleAsyncPendingHealth(body,b44){")[1]?.split("async function handleInboxDrain")[0];
 assert.ok(panelApi);
 assert.match(panelApi,/inboxReviewAuth/);
 assert.match(panelApi,/confirm_test_recovery!==true/);
 assert.match(panelApi,/row.organization_id!==auth.org/);
 assert.match(panelApi,/retry:"manual"/);
 const panel=fs.readFileSync("src/components/delivery/nex/SofiaAsyncRecoveryPanel.jsx","utf8");
 assert.match(panel,/mode!=="test"/);
 assert.match(panel,/confirm_test_recovery:true/);
 const parent=fs.readFileSync("src/components/delivery/nex/WhatsAppAutomationPanel.jsx","utf8");
 assert.match(parent,/SofiaAsyncRecoveryPanel/);
 assert.match(entry,/body.action==="inbox_async_health"/);
 assert.match(entry,/body.action==="inbox_async_manual_recovery"/);
});

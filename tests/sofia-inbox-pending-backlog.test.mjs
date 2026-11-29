import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
 listIncidentPendingBacklog,closeReviewedPendingInboxMessage,MANUALLY_CLOSED_NO_REPLAY
} from "../base44/functions/nexWhatsAppCommerce/inboxIncidentAdmin.mjs";
import {INBOX_RECONCILIATION_REQUIRED} from "../base44/functions/nexWhatsAppCommerce/inboxRecoveryModel.mjs";

const NOW=Date.parse("2026-11-19T12:00:00.000Z");
const at=offset=>new Date(NOW-offset).toISOString();
const org="store-A",contact="5598987654321@s.whatsapp.net";
const failed=()=>({id:"blocker",organization_id:org,contact_key:contact,incoming_id:"wa-blocker",
 body:"confirmar",received_at:at(3600000),updated_date:at(120000),
 status:"failed",last_error:INBOX_RECONCILIATION_REQUIRED});
const pending=(id,age=300000,overrides={})=>({id,organization_id:org,contact_key:contact,
 incoming_id:"wa-"+id,body:"mensagem cliente",received_at:at(age),source_timestamp:NOW-age,
 updated_date:at(100000),status:"pending",last_error:"",...overrides});
const decision={
 expected_updated_date:at(100000),outcome:"handled_by_human",
 evidence_reference:"REVIEW-20261119-001",
 verified_session:true,verified_orders:true,verified_provider:true,
 verified_customer_contact:true,acknowledge_no_replay:true
};
function harness({records=[failed(),pending("m1")],mode="off",pauseAge=120000}={}){
 const rows=records.map(x=>({...x})),audit=[];
 const connection={id:"conn-A",organization_id:org,active:true,automation_mode:mode,
  updated_date:at(pauseAge)};
 let attempts=0,updates=0;
 const match=(r,q)=>Object.entries(q||{}).every(([k,v])=>
  v&&typeof v==="object"&&Array.isArray(v.$in)?v.$in.includes(r[k]):r[k]===v);
 const svc={
  NexWhatsAppInbox:{
   get:async id=>rows.find(x=>x.id===id)||null,
   filter:async(q,opts={})=>rows.filter(x=>match(x,q)).slice(0,opts.limit||100),
   updateMany:async(q,ops)=>{
    attempts++;
    const row=rows.find(x=>match(x,q));
    if(!row)return {updated:0};
    updates++;Object.assign(row,structuredClone(ops.$set),{updated_date:at(-updates)});
    return {updated:1};
   }
  },
  NexWhatsAppConnection:{filter:async(q)=>match(connection,q)?[{...connection}]:[]},
  NexInboxIncidentAudit:{create:async value=>{
   const entry={id:"audit-"+(audit.length+1),...structuredClone(value)};
   audit.push(entry);return entry;
  }}
 };
 return {rows,audit,connection,svc,stats:()=>({attempts,updates,created:audit.length}),
  list:(id="blocker",organizationId=org)=>listIncidentPendingBacklog(svc,{
   organizationId,blockerId:id,now:NOW
  }),
  close:(id="m1",d=decision,organizationId=org,blockerId="blocker")=>
   closeReviewedPendingInboxMessage(svc,{organizationId,blockerId,pendingId:id,
    operator:{email:"owner@example.com"},decision:d,now:NOW})
 };
}
test("lista pendências por contato e organização, ordenadas e sem revelar o texto",async()=>{
 const h=harness({records:[pending("m2",200000),failed(),
  pending("m1",300000),pending("foreign",400000,{organization_id:"store-B"}),
  pending("othercontact",500000,{contact_key:"5598999998888@s.whatsapp.net"})]});
 const res=await h.list();
 assert.equal(res.ok,true);
 assert.equal(res.has_processing,false);
 assert.deepEqual(res.pending.map(x=>x.id),["m1","m2"]);
 assert.deepEqual(res.pending.map(x=>x.expected_updated_date),[decision.expected_updated_date,decision.expected_updated_date]);
 assert.doesNotMatch(JSON.stringify(res),/mensagem cliente|5598987654321|5598999998888|wa-foreign/);
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
});
test("não permite investigar incidente de outra empresa",async()=>{
 const h=harness();
 const res=await h.list("blocker","store-B");
 assert.equal(res.code,"INCIDENT_NOT_FOUND");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
});
test("requer o incidente original ainda bloqueado",async()=>{
 const h=harness({records:[failed(),pending("m1")]});
 h.rows[0].last_error=MANUALLY_CLOSED_NO_REPLAY;
 assert.equal((await h.list()).code,"INCIDENT_ALREADY_HANDLED");
 assert.equal((await h.close()).code,"BLOCKING_INCIDENT_REQUIRED");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
});
test("recusa encerramento quando a automação está ativa ou a pausa é recente",async()=>{
 const active=harness({mode:"live"});
 const recent=harness({pauseAge:20000});
 assert.equal((await active.close()).code,"PAUSE_AUTOMATION_FIRST");
 assert.equal((await recent.close()).code,"PAUSE_SETTLING");
 assert.deepEqual(active.stats(),{attempts:0,updates:0,created:0});
 assert.deepEqual(recent.stats(),{attempts:0,updates:0,created:0});
});
test("sem verificação do cliente ou provedor e sem referência a ação é recusada",async()=>{
 const h=harness();
 for(const d of [
  {...decision,verified_customer_contact:false},
  {...decision,verified_provider:false},
  {...decision,acknowledge_no_replay:false},
  {...decision,evidence_reference:"curto"},
  {...decision,outcome:"automatic_retry"}
 ])assert.equal((await h.close("m1",d)).code,"EVIDENCE_CHECKLIST_REQUIRED");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
});
test("processamento ativo e processamento antigo bloqueiam igualmente o encerramento",async()=>{
 for(const age of [10000,1800000]){
  const h=harness({records:[failed(),pending("m1"),
   pending("processing",age,{status:"processing",processing_started_at:at(age)})]});
  assert.equal((await h.close()).code,"WORKER_MAY_STILL_BE_ACTIVE");
  assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
 }
});
test("somente a mensagem pendente mais antiga pode ser encerrada",async()=>{
 const h=harness({records:[failed(),pending("m2",150000),pending("m1",300000)]});
 assert.equal((await h.close("m2")).code,"REVIEW_OLDEST_PENDING_FIRST");
 assert.equal(h.audit.length,0);
 assert.equal(h.rows[1].status,"pending");
});
test("verificação de versão evita encerrar conteúdo modificado",async()=>{
 const h=harness();
 assert.equal((await h.close("m1",{...decision,expected_updated_date:at(200000)})).code,"PENDING_VERSION_CONFLICT");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
});
test("encerramento manual audita antes de limpar e não cria pedido ou envia mensagem",async()=>{
 const h=harness();
 let auditExistsBeforeCas=false;
 const update=h.svc.NexWhatsAppInbox.updateMany;
 h.svc.NexWhatsAppInbox.updateMany=async(...args)=>{
  auditExistsBeforeCas=h.audit.length>0;
  return update(...args);
 };
 const res=await h.close();
 assert.equal(res.ok,true);
 assert.equal(res.no_replay,true);
 assert.equal(auditExistsBeforeCas,true);
 assert.deepEqual(h.stats(),{attempts:1,updates:1,created:1});
 const row=h.rows[1];
 assert.equal(row.status,"failed");
 assert.equal(row.last_error,MANUALLY_CLOSED_NO_REPLAY);
 assert.equal(row.body,"");
 assert.equal(row.contact_phone,"");
 assert.equal(row.resolution_audit_id,"audit-1");
 assert.equal(h.audit[0].outcome,"handled_by_human");
 assert.equal(h.audit[0].verified_customer_contact,true);
 assert.equal(h.audit[0].operator_id,"owner@example.com");
});
test("pendências sucessivas só são encerradas na ordem e liberam revisão do incidente principal",async()=>{
 const h=harness({records:[failed(),pending("m1",300000),
  pending("m2",100000,{updated_date:at(100000)})]});
 assert.equal((await h.close("m1")).ok,true);
 assert.equal((await h.close("m2")).ok,true);
 assert.equal(h.audit.length,2);
 assert.equal(h.rows.filter(x=>x.status==="pending").length,0);
 assert.equal(h.rows[0].last_error,INBOX_RECONCILIATION_REQUIRED);
});
test("duplicidade não volta a encerrar nem gerar auditoria",async()=>{
 const h=harness();
 assert.equal((await h.close()).ok,true);
 assert.equal((await h.close()).code,"PENDING_ALREADY_HANDLED");
 assert.deepEqual(h.stats(),{attempts:1,updates:1,created:1});
});
test("mensagem alterada entre conferência e CAS não é encerrada",async()=>{
 const h=harness();
 const original=h.svc.NexInboxIncidentAudit.create;
 h.svc.NexInboxIncidentAudit.create=async data=>{
  const audit=await original(data);
  h.rows[1].status="processing";
  return audit;
 };
 assert.equal((await h.close()).code,"WORKER_MAY_STILL_BE_ACTIVE");
 assert.equal(h.rows[1].body,"mensagem cliente");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:1});
});
test("se a automação muda após gravar a tentativa, o incidente permanece pendente",async()=>{
 const h=harness();const original=h.svc.NexInboxIncidentAudit.create;
 h.svc.NexInboxIncidentAudit.create=async data=>{
  const v=await original(data);h.connection.automation_mode="live";return v;
 };
 assert.equal((await h.close()).code,"AUTOMATION_CHANGED");
 assert.equal(h.rows[1].status,"pending");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:1});
});
test("conflito de atualização preserva mensagem e mantém tentativa auditada",async()=>{
 const h=harness();h.svc.NexWhatsAppInbox.updateMany=async()=>({updated:0});
 assert.equal((await h.close()).code,"PENDING_VERSION_CONFLICT");
 assert.equal(h.rows[1].status,"pending");
 assert.equal(h.rows[1].body,"mensagem cliente");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:1});
});
test("falha ao salvar auditoria impede qualquer limpeza da mensagem",async()=>{
 const h=harness();h.svc.NexInboxIncidentAudit.create=async()=>{throw Error("AUDIT_UNAVAILABLE");};
 await assert.rejects(h.close(),/AUDIT_UNAVAILABLE/);
 assert.equal(h.rows[1].status,"pending");
 assert.deepEqual(h.stats(),{attempts:0,updates:0,created:0});
});
test("rotas usam permissão do proprietário e UI nunca chama processamento automático",()=>{
 const entry=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const guard=entry.split("async function inboxReviewAuth(b44,body){")[1].split("async function handleInboxIncidentList")[0];
 assert.match(guard,/ownerAuthorized\(b44,user,org\)/);
 const handlers=entry.split("async function handleInboxPendingList(body,b44){")[1].split("async function handleInboxDrain")[0];
 assert.match(handlers,/inboxReviewAuth/);
 assert.match(handlers,/listIncidentPendingBacklog/);
 assert.match(handlers,/closeReviewedPendingInboxMessage/);
 assert.doesNotMatch(handlers,/providerJson|createNativeOrder|runTurn\(/);
 const ui=fs.readFileSync("src/components/delivery/nex/SofiaPendingBacklogReview.jsx","utf8");
 assert.match(ui,/action:"inbox_pending_close"/);
 assert.match(ui,/action:"inbox_pending_list"/);
 assert.doesNotMatch(ui,/action:"process_inbox"/);
 const parent=fs.readFileSync("src/components/delivery/nex/SofiaInboxIncidentPanel.jsx","utf8");
 assert.match(parent,/SofiaPendingBacklogReview/);
 const schema=JSON.parse(fs.readFileSync("base44/entities/NexInboxIncidentAudit.jsonc","utf8"));
 assert.ok(schema.properties.action.enum.includes("manual_pending_close_no_replay"));
 assert.equal(schema.rls.update,false);
 assert.equal(schema.rls.delete,false);
});
test("desempate por horário de chegada segue a mesma ordem do worker",async()=>{
 const h=harness({records:[failed(),
  pending("later",100000,{source_timestamp:12345,updated_date:at(100000)}),
  pending("earlier",200000,{source_timestamp:12345,updated_date:at(100000)})]});
 const r=await h.list();
 assert.deepEqual(r.pending.map(x=>x.id),["earlier","later"]);
 assert.equal((await h.close("later")).code,"REVIEW_OLDEST_PENDING_FIRST");
});

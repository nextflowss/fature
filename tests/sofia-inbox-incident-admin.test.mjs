import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {listInboxIncidents,closeReviewedInboxIncident,MANUALLY_CLOSED_NO_REPLAY} from "../base44/functions/nexWhatsAppCommerce/inboxIncidentAdmin.mjs";
import {INBOX_RECONCILIATION_REQUIRED} from "../base44/functions/nexWhatsAppCommerce/inboxRecoveryModel.mjs";

const NOW=Date.parse("2026-11-19T03:20:00.000Z");
const time=offset=>new Date(NOW-offset).toISOString();
const tenant="store-A",contact="5598999912345@s.whatsapp.net";
const mk=(id,opts={})=>({
 id,organization_id:tenant,contact_key:contact,incoming_id:"UAZ-"+id,
 body:"CONFIRMAR o pedido",status:"failed",
 last_error:INBOX_RECONCILIATION_REQUIRED,failure_class:"RATE_LIMIT",
 received_at:time(60*60*1000),updated_date:time(120000),
 customer_label:"Cliente",contact_phone:"5598999912345",...opts
});
const decision={
 expected_updated_date:time(120000),
 outcome:"neither_executed_verified",
 evidence_reference:"ORDER-NOT-FOUND-20261119",
 verified_session:true,verified_orders:true,verified_provider:true,
 acknowledge_no_replay:true
};
function setup({rows=[mk("failed-1")],mode="off",pausedFor=120000}={}){
 const records=rows.map(x=>({...x}));
 let updates=0,creates=0;
 const audit=[];
 const connection={id:"connection-1",organization_id:tenant,active:true,
  automation_mode:mode,updated_date:time(pausedFor)};
 const matches=(row,query)=>Object.entries(query||{}).every(([key,expected])=>
  expected&&typeof expected==="object"&&Array.isArray(expected.$in)?
   expected.$in.includes(row[key]):row[key]===expected);
 const svc={
  NexWhatsAppInbox:{
   get:async id=>records.find(row=>row.id===id)||null,
   filter:async(query,options={})=>records.filter(row=>matches(row,query)).slice(0,options.limit||100),
   updateMany:async(query,patch)=>{
    const row=records.find(r=>matches(r,query));
    if(!row)return {updated:0};
    updates++;Object.assign(row,structuredClone(patch.$set||{}),{updated_date:time(-updates)});
    return {updated:1};
   }
  },
  NexWhatsAppConnection:{filter:async(query)=>matches(connection,query)?[{...connection}]:[]},
  NexInboxIncidentAudit:{create:async data=>{
   creates++;const saved={...structuredClone(data),id:"audit-"+creates};
   audit.push(saved);return saved;
  }}
 };
 return {records,connection,audit,svc,counters:()=>({updates,creates}),
  run:(decisionValue=decision,id="failed-1",org=tenant)=>closeReviewedInboxIncident(svc,{
   organizationId:org,inboxId:id,operator:{email:"operador@exemplo.com"},
   decision:decisionValue,now:NOW
  })};
}
test("lista apenas incidentes do tenant, sem texto de pedido ou número completo",async()=>{
 const other=mk("other",{organization_id:"store-B"});
 const stale=mk("processing-1",{status:"processing",last_error:"",
  processing_started_at:time(16*60*1000)});
 const recent=mk("processing-new",{status:"processing",last_error:"",
  processing_started_at:time(1*60*1000)});
 const closed=mk("closed",{last_error:MANUALLY_CLOSED_NO_REPLAY});
 const h=setup({rows:[mk("failed-1"),other,stale,recent,closed]});
 const result=await listInboxIncidents(h.svc,tenant,NOW);
 assert.equal(result.sample_partial,false);
 assert.equal(result.incidents.length,2);
 assert.deepEqual(result.incidents.map(r=>r.id),["failed-1","processing-1"]);
 assert.equal(result.incidents[0].closure_supported,true);
 assert.equal(result.incidents[1].closure_supported,false);
 assert.equal(result.incidents[0].contact_last4,"2345");
 assert.ok(result.incidents[0].provider_message_id==="UAZ-failed-1");
 assert.doesNotMatch(JSON.stringify(result),/CONFIRMAR o pedido|5598999912345|Cliente/);
});
test("exige checagem de sessão, pedidos, UAZAPI, não replay e evidência",async()=>{
 const h=setup();
 const invalid={...decision,verified_provider:false};
 const r=await h.run(invalid);
 assert.equal(r.code,"EVIDENCE_CHECKLIST_REQUIRED");
 const noReference=await h.run({...decision,evidence_reference:"a"});
 assert.equal(noReference.code,"EVIDENCE_CHECKLIST_REQUIRED");
 const r2=await h.run({...decision,outcome:"reprocess"});
 assert.equal(r2.code,"EVIDENCE_CHECKLIST_REQUIRED");
 assert.deepEqual(h.counters(),{updates:0,creates:0});
});
test("não permite revisar incidente de outra organização",async()=>{
 const h=setup();
 const res=await h.run(decision,"failed-1","store-B");
 assert.equal(res.code,"INCIDENT_NOT_FOUND");
 assert.deepEqual(h.counters(),{updates:0,creates:0});
});
test("sem pausa e sem estabilização bloqueia qualquer mutação",async()=>{
 const live=setup({mode:"live"});assert.equal((await live.run()).code,"PAUSE_AUTOMATION_FIRST");
 const settling=setup({pausedFor:20000});assert.equal((await settling.run()).code,"PAUSE_SETTLING");
 assert.deepEqual(live.counters(),{updates:0,creates:0});
 assert.deepEqual(settling.counters(),{updates:0,creates:0});
});
test("versão desatualizada não encerra sem ciência do operador",async()=>{
 const h=setup();const r=await h.run({...decision,expected_updated_date:time(200000)});
 assert.equal(r.code,"INCIDENT_VERSION_CONFLICT");
 assert.deepEqual(h.counters(),{updates:0,creates:0});
});
test("mensagem pendente do mesmo contato impede fechar falha",async()=>{
 const h=setup({rows:[mk("failed-1"),mk("pending-1",{
  status:"pending",last_error:"",body:"PIX",updated_date:time(3000)
 })]});
 assert.equal((await h.run()).code,"BACKLOG_REQUIRES_REVIEW");
 assert.deepEqual(h.counters(),{updates:0,creates:0});
});
test("processamento antigo não pode ser encerrado sem verificação de worker",async()=>{
 const h=setup({rows:[mk("processing-1",{status:"processing",last_error:"",
  processing_started_at:time(20*60*1000)})]});
 const r=await h.run(decision,"processing-1");
 assert.equal(r.code,"STALE_WORKER_NEEDS_INVESTIGATION");
 assert.deepEqual(h.counters(),{updates:0,creates:0});
});
test("fechamento audita tentativa antes do CAS e apaga conteúdo sem replay",async()=>{
 const h=setup();let auditedBeforeUpdate=false;
 const original=h.svc.NexWhatsAppInbox.updateMany;
 h.svc.NexWhatsAppInbox.updateMany=async(...args)=>{
  auditedBeforeUpdate=h.audit.length===1;return original(...args);
 };
 const r=await h.run();
 assert.equal(r.ok,true);
 assert.equal(r.no_replay,true);
 assert.equal(auditedBeforeUpdate,true);
 assert.equal(h.counters().creates,1);
 assert.equal(h.counters().updates,1);
 assert.equal(h.audit[0].action,"manual_close_no_replay");
 assert.equal(h.audit[0].organization_id,tenant);
 assert.equal(h.audit[0].outcome,decision.outcome);
 assert.equal(h.audit[0].operator_id,"operador@exemplo.com");
 const incident=h.records[0];
 assert.equal(incident.last_error,MANUALLY_CLOSED_NO_REPLAY);
 assert.equal(incident.status,"failed");
 assert.equal(incident.body,"");
 assert.equal(incident.contact_phone,"");
 assert.equal(incident.resolution_audit_id,h.audit[0].id);
 assert.equal(incident.resolution_outcome,decision.outcome);
});
test("segunda tentativa não grava outra decisão nem reenvia",async()=>{
 const h=setup();assert.equal((await h.run()).ok,true);
 const second=await h.run();
 assert.equal(second.code,"INCIDENT_ALREADY_HANDLED");
 assert.deepEqual(h.counters(),{updates:1,creates:1});
});
test("alteração de automação entre auditoria e gravação bloqueia CAS",async()=>{
 const h=setup();
 const original=h.svc.NexInboxIncidentAudit.create;
 h.svc.NexInboxIncidentAudit.create=async data=>{
  const audit=await original(data);
  h.connection.automation_mode="live";
  return audit;
 };
 const r=await h.run();
 assert.equal(r.code,"AUTOMATION_CHANGED");
 assert.deepEqual(h.counters(),{updates:0,creates:1});
 assert.equal(h.records[0].last_error,INBOX_RECONCILIATION_REQUIRED);
});
test("conflito de CAS preserva o incidente e registra tentativa",async()=>{
 const h=setup();h.svc.NexWhatsAppInbox.updateMany=async()=>({updated:0});
 const r=await h.run();
 assert.equal(r.code,"INCIDENT_VERSION_CONFLICT");
 assert.equal(h.records[0].last_error,INBOX_RECONCILIATION_REQUIRED);
 assert.equal(h.counters().creates,1);
});
test("rotas de revisão são restritas e não chamam checkout ou envio",()=>{
 const source=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const auth=source.split("async function inboxReviewAuth(b44,body){")[1]?.split("async function handleInboxIncidentList")[0];
 assert.ok(auth);
 assert.match(auth,/ownerAuthorized\(b44,user,org\)/);
 const section=source.split("async function handleInboxIncidentList(body,b44){")[1]?.split("async function handleInboxDrain")[0];
 assert.ok(section);
 assert.match(section,/closeReviewedInboxIncident/);
 assert.match(section,/listInboxIncidents/);
 assert.doesNotMatch(section,/providerJson|createNativeOrder|runTurn\(/);
 assert.match(source,/body.action==="inbox_incidents"/);
 assert.match(source,/body.action==="inbox_incident_close"/);
 const panel=fs.readFileSync("src/components/delivery/nex/WhatsAppAutomationPanel.jsx","utf8");
 assert.match(panel,/SofiaInboxIncidentPanel/);
 const ui=fs.readFileSync("src/components/delivery/nex/SofiaInboxIncidentPanel.jsx","utf8");
 assert.match(ui,/action:"inbox_incident_close"/);
 assert.match(ui,/!paused/);
});
test("auditoria é escrita uma vez e protegida contra update/delete por RLS",()=>{
 const schema=JSON.parse(fs.readFileSync("base44/entities/NexInboxIncidentAudit.jsonc","utf8"));
 assert.equal(schema.name,"NexInboxIncidentAudit");
 assert.equal(schema.rls.update,false);
 assert.equal(schema.rls.delete,false);
 assert.deepEqual(schema.rls.read,{user_condition:{role:"admin"}});
 assert.deepEqual(schema.rls.create,{user_condition:{role:"admin"}});
});
test("falha ao salvar auditoria não libera mensagem nem registra falso sucesso",async()=>{
 const h=setup();
 h.svc.NexInboxIncidentAudit.create=async()=>{throw Error("AUDIT_STORE_UNAVAILABLE");};
 await assert.rejects(h.run(),/AUDIT_STORE_UNAVAILABLE/);
 assert.equal(h.records[0].last_error,INBOX_RECONCILIATION_REQUIRED);
 assert.deepEqual(h.counters(),{updates:0,creates:0});
});

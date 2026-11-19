// Administrative review of ambiguous Sofia WhatsApp inbox incidents.
// No WhatsApp send, checkout, order mutation or automatic replay is allowed here.
import {staleProcessingLease,INBOX_RECONCILIATION_REQUIRED} from "./inboxRecoveryModel.mjs";

export const MANUALLY_CLOSED_NO_REPLAY="MANUALLY_CLOSED_NO_REPLAY";
export const INCIDENT_PAUSE_SETTLE_MS=60000;
export const INCIDENT_SAMPLE_LIMIT=150;
const CLOSE_OUTCOMES=new Set([
 "order_and_reply_verified",
 "order_only_verified",
 "reply_only_verified",
 "neither_executed_verified"
]);
const safeText=(value,max=140)=>String(value??"").trim().slice(0,max);
const entries=value=>Array.isArray(value)?value:Array.isArray(value?.items)?value.items:[];
const dateMs=value=>{const t=Date.parse(String(value||""));return Number.isFinite(t)?t:0;};
const result=(code,status=409)=>({ok:false,code,status});
const scopeFor=row=>({organization_id:row.organization_id,contact_key:row.contact_key});
const incidentRequired=row=>row?.status==="failed"&&row?.last_error===INBOX_RECONCILIATION_REQUIRED;
const isIncident=(row,now)=>incidentRequired(row)||staleProcessingLease(row,now);
const contactTail=value=>{
 const local=String(value||"").split("@")[0];
 return /^\d{10,15}$/.test(local)?local.slice(-4):"";
};
export function incidentView(row,now=Date.now()){
 if(!isIncident(row,now))return null;
 const timestamp=dateMs(row.received_at);
 const age=timestamp?Math.floor(Math.max(0,now-timestamp)/60000):null;
 return {
  id:safeText(row.id,120),
  expected_updated_date:safeText(row.updated_date,80),
  provider_message_id:safeText(row.incoming_id,200),
  contact_last4:contactTail(row.contact_key),
  received_at:safeText(row.received_at,40),
  status:row.status,
  failure_class:safeText(row.failure_class||"UNCLASSIFIED",35),
  age_minutes:age,
  stale_processing:staleProcessingLease(row,now),
  closure_supported:incidentRequired(row)
 };
}
export async function listInboxIncidents(svc,organizationId,now=Date.now()){
 const rows=entries(await svc.NexWhatsAppInbox.filter({
  organization_id:organizationId,status:{$in:["processing","failed"]}
 },{sort:"-received_at",limit:INCIDENT_SAMPLE_LIMIT}));
 return {incidents:rows.map(row=>incidentView(row,now)).filter(Boolean),
  sample_partial:rows.length===INCIDENT_SAMPLE_LIMIT};
}
const verifiedDecision=body=>{
 if(!CLOSE_OUTCOMES.has(body?.outcome))return false;
 if(typeof body?.evidence_reference!=="string"||
  !/^[A-Za-z0-9][A-Za-z0-9_.:-]{7,89}$/.test(body.evidence_reference))return false;
 if(body?.verified_session!==true||body?.verified_orders!==true||
  body?.verified_provider!==true||body?.acknowledge_no_replay!==true)return false;
 return true;
};
// Only failed rows can be closed through this API. A stale "processing" lease
// may still be running and requires a separate worker-liveness investigation.
export async function closeReviewedInboxIncident(svc,{organizationId,inboxId,operator,decision,now=Date.now()}={}){
 const org=safeText(organizationId,120),id=safeText(inboxId,120);
 const operatorId=safeText(operator?.email||operator?.id,160);
 if(!org||!id||!operatorId)return result("INVALID_REVIEW",400);
 if(!verifiedDecision(decision))return result("EVIDENCE_CHECKLIST_REQUIRED",400);
 const row=await svc.NexWhatsAppInbox.get(id);
 if(!row||row.organization_id!==org)return result("INCIDENT_NOT_FOUND",404);
 if(!incidentRequired(row))return result(
  row.status==="processing"?"STALE_WORKER_NEEDS_INVESTIGATION":"INCIDENT_ALREADY_HANDLED"
 );
 if(safeText(decision?.expected_updated_date,80)!==safeText(row.updated_date,80)||
  !row.updated_date)return result("INCIDENT_VERSION_CONFLICT");
 const connRows=entries(await svc.NexWhatsAppConnection.filter({organization_id:org,active:true},{limit:2}));
 if(connRows.length!==1||connRows[0].automation_mode!=="off")return result("PAUSE_AUTOMATION_FIRST");
 const conn=connRows[0];
 const settledAt=dateMs(conn.updated_date);
 if(!settledAt||now-settledAt<INCIDENT_PAUSE_SETTLE_MS)return result("PAUSE_SETTLING");
 const scoped=scopeFor(row);
 const queued=async()=>entries(await svc.NexWhatsAppInbox.filter({
  ...scoped,status:{$in:["pending","processing"]}
 },{limit:1})).length>0;
 if(await queued())return result("BACKLOG_REQUIRES_REVIEW");
 // Append an immutable intent record BEFORE changing the incident.
 // In case of a CAS conflict, the audit shows an attempt, not a completed closure.
 const audit=await svc.NexInboxIncidentAudit.create({
  organization_id:org,inbox_id:id,
  provider_message_id:safeText(row.incoming_id,200),
  operator_id:operatorId,action:"manual_close_no_replay",
  outcome:decision.outcome,
  evidence_reference:decision.evidence_reference,
  verified_session:true,verified_orders:true,verified_provider:true,
  original_status:row.status,original_failure_class:safeText(row.failure_class,35),
  attempted_at:new Date(now).toISOString()
 });
 if(!audit?.id)throw new Error("AUDIT_PERSIST_FAILED");
 // Re-check state after the audit write so a resumed automation cannot be
 // silently treated as paused. No backend call here launches a worker.
 const currentConnection=entries(await svc.NexWhatsAppConnection.filter({
  organization_id:org,active:true
 },{limit:2}));
 if(currentConnection.length!==1||currentConnection[0].id!==conn.id||
  currentConnection[0].automation_mode!=="off"||
  currentConnection[0].updated_date!==conn.updated_date)return result("AUTOMATION_CHANGED");
 if(await queued())return result("BACKLOG_REQUIRES_REVIEW");
 const changed=await svc.NexWhatsAppInbox.updateMany({
  id,organization_id:org,contact_key:row.contact_key,
  status:"failed",last_error:INBOX_RECONCILIATION_REQUIRED,
  updated_date:row.updated_date
 },{$set:{
  last_error:MANUALLY_CLOSED_NO_REPLAY,body:"",contact_phone:"",customer_label:"",
  resolved_at:new Date(now).toISOString(),resolved_by:operatorId,
  resolution_audit_id:audit.id,resolution_outcome:decision.outcome
 }});
 if(changed?.updated!==1)return result("INCIDENT_VERSION_CONFLICT");
 return {ok:true,closed:true,no_replay:true,audit_id:audit.id,incident_id:id};
}

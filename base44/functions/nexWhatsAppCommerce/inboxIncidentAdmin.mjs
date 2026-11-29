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

 
// Follow-up pending messages are not silently replayed after an ambiguous
// failure. An owner can only close the oldest pending entry after investigating
// the original message in WhatsApp and handling the customer outside the bot.
export const PENDING_NO_REPLAY_OUTCOMES=["handled_by_human","obsolete_after_review"];
export const MAX_PENDING_REVIEW=100;
// Mirror whatsappInboxModel.orderInboundMessages so an operator never closes
// a newer pending message before one that would run first in the worker.
const pendingOrder=(a,b)=>
 Number(a.source_timestamp||0)-Number(b.source_timestamp||0)||
 dateMs(a.received_at)-dateMs(b.received_at)||
 String(a.incoming_id||"").localeCompare(String(b.incoming_id||""));
const pendingRows=async(svc,scope)=>entries(await svc.NexWhatsAppInbox.filter({
 ...scope,status:"pending"
},{limit:MAX_PENDING_REVIEW+1}));
const processingExists=async(svc,scope)=>entries(await svc.NexWhatsAppInbox.filter({
 ...scope,status:"processing"
},{limit:1})).length>0;
export const pendingView=(row,now=Date.now())=>({
 id:safeText(row.id,120),
 expected_updated_date:safeText(row.updated_date,80),
 provider_message_id:safeText(row.incoming_id,200),
 received_at:safeText(row.received_at,40),
 age_minutes:dateMs(row.received_at)?Math.floor(Math.max(0,now-dateMs(row.received_at))/60000):null
});
export async function listIncidentPendingBacklog(svc,{organizationId,blockerId,now=Date.now()}={}){
 const org=safeText(organizationId,120),id=safeText(blockerId,120);
 if(!org||!id)return result("INVALID_REVIEW",400);
 const blocker=await svc.NexWhatsAppInbox.get(id);
 if(!blocker||blocker.organization_id!==org)return result("INCIDENT_NOT_FOUND",404);
 if(!incidentRequired(blocker))return result("INCIDENT_ALREADY_HANDLED");
 const scope=scopeFor(blocker);
 const [queued,hasProcessing]=await Promise.all([
  pendingRows(svc,scope),processingExists(svc,scope)
 ]);
 return {ok:true,blocker_id:id,
  pending:queued.slice().sort(pendingOrder).slice(0,MAX_PENDING_REVIEW).map(row=>pendingView(row,now)),
  sample_partial:queued.length>MAX_PENDING_REVIEW,has_processing:hasProcessing
 };
}
const validPendingDecision=decision=>
 PENDING_NO_REPLAY_OUTCOMES.includes(decision?.outcome)&&
 typeof decision?.evidence_reference==="string"&&
 /^[A-Za-z0-9][A-Za-z0-9_.:-]{7,89}$/.test(decision.evidence_reference)&&
 decision.verified_session===true&&decision.verified_orders===true&&
 decision.verified_provider===true&&decision.verified_customer_contact===true&&
 decision.acknowledge_no_replay===true;

// All writes are operator-initiated, never a process_inbox or runBatch call.
// No processing row may exist on this contact, regardless of its age.
export async function closeReviewedPendingInboxMessage(svc,{
 organizationId,blockerId,pendingId,operator,decision,now=Date.now()
}={}){
 const org=safeText(organizationId,120),blockerKey=safeText(blockerId,120),
  pendingKey=safeText(pendingId,120),operatorId=safeText(operator?.email||operator?.id,160);
 if(!org||!blockerKey||!pendingKey||!operatorId||blockerKey===pendingKey)
  return result("INVALID_REVIEW",400);
 if(!validPendingDecision(decision))return result("EVIDENCE_CHECKLIST_REQUIRED",400);
 const [blocker,row]=await Promise.all([
  svc.NexWhatsAppInbox.get(blockerKey),svc.NexWhatsAppInbox.get(pendingKey)
 ]);
 if(!blocker||blocker.organization_id!==org||!incidentRequired(blocker))
  return result("BLOCKING_INCIDENT_REQUIRED");
 if(!row||row.organization_id!==org||row.contact_key!==blocker.contact_key)
  return result("PENDING_MESSAGE_NOT_FOUND",404);
 if(row.status!=="pending")return result("PENDING_ALREADY_HANDLED");
 if(!row.updated_date||safeText(row.updated_date,80)!==safeText(decision.expected_updated_date,80))
  return result("PENDING_VERSION_CONFLICT");
 const scope=scopeFor(row);
 const connections=entries(await svc.NexWhatsAppConnection.filter({
  organization_id:org,active:true
 },{limit:2}));
 if(connections.length!==1||connections[0].automation_mode!=="off")
  return result("PAUSE_AUTOMATION_FIRST");
 const conn=connections[0],pausedAt=dateMs(conn.updated_date);
 if(!pausedAt||now-pausedAt<INCIDENT_PAUSE_SETTLE_MS)
  return result("PAUSE_SETTLING");
 if(await processingExists(svc,scope))return result("WORKER_MAY_STILL_BE_ACTIVE");
 let queue=await pendingRows(svc,scope);
 if(queue.length>MAX_PENDING_REVIEW)return result("PENDING_SAMPLE_INCOMPLETE");
 queue=queue.sort(pendingOrder);
 if(queue[0]?.id!==pendingKey)return result("REVIEW_OLDEST_PENDING_FIRST");
 // The audit record describes the operator's attempt. It must exist before
 // any destructive scrubbing of the original message.
 const audit=await svc.NexInboxIncidentAudit.create({
  organization_id:org,inbox_id:pendingKey,
  provider_message_id:safeText(row.incoming_id,200),
  operator_id:operatorId,action:"manual_pending_close_no_replay",
  outcome:decision.outcome,
  evidence_reference:decision.evidence_reference,
  verified_session:true,verified_orders:true,verified_provider:true,
  verified_customer_contact:true,
  original_status:"pending",original_failure_class:"UNPROCESSED",
  attempted_at:new Date(now).toISOString()
 });
 if(!audit?.id)throw Error("AUDIT_PERSIST_FAILED");
 // Verify pause, unresolved blocker, worker absence and exact queue head again.
 // CAS below rejects a worker racing to claim this message.
 const [currentConnections,currentBlocker,hasProcessing,updatedQueue]=await Promise.all([
  svc.NexWhatsAppConnection.filter({organization_id:org,active:true},{limit:2}),
  svc.NexWhatsAppInbox.get(blockerKey),
  processingExists(svc,scope),pendingRows(svc,scope)
 ]);
 const activeConnections=entries(currentConnections);
 if(activeConnections.length!==1||activeConnections[0].id!==conn.id||
  activeConnections[0].automation_mode!=="off"||
  activeConnections[0].updated_date!==conn.updated_date)return result("AUTOMATION_CHANGED");
 if(!currentBlocker||!incidentRequired(currentBlocker)||
  currentBlocker.organization_id!==org||currentBlocker.contact_key!==row.contact_key)
  return result("BLOCKING_INCIDENT_CHANGED");
 if(hasProcessing)return result("WORKER_MAY_STILL_BE_ACTIVE");
 if(updatedQueue.length>MAX_PENDING_REVIEW)return result("PENDING_SAMPLE_INCOMPLETE");
 if(updatedQueue.sort(pendingOrder)[0]?.id!==pendingKey)
  return result("PENDING_QUEUE_CHANGED");
 const changed=await svc.NexWhatsAppInbox.updateMany({
  id:pendingKey,organization_id:org,contact_key:row.contact_key,
  incoming_id:row.incoming_id,status:"pending",updated_date:row.updated_date
 },{$set:{
  status:"failed",last_error:MANUALLY_CLOSED_NO_REPLAY,
  failure_class:"MANUAL_RECONCILIATION",body:"",contact_phone:"",customer_label:"",
  resolved_at:new Date(now).toISOString(),resolved_by:operatorId,
  resolution_audit_id:audit.id,resolution_outcome:decision.outcome
 }});
 if(changed?.updated!==1)return result("PENDING_VERSION_CONFLICT");
 return {ok:true,closed:true,no_replay:true,audit_id:audit.id,pending_id:pendingKey};
}

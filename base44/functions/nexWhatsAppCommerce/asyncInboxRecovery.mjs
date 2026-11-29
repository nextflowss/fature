// Recovery decisions for opt-in test inbox workers. No order or provider calls.
// A pending item alone is not sufficient for replay: never recover around an
// unresolved failure or a worker that may already be executing for the contact.
export const ASYNC_RETRY_MIN_AGE_MS=30*1000;
export const ASYNC_RETRY_MAX_ATTEMPTS=5;
export const ASYNC_RETRY_PROOF_LIFETIME_MS=10*60*1000;
export const ASYNC_BACKLOG_SAMPLE=100;
const ms=value=>{const parsed=Date.parse(String(value||""));return Number.isFinite(parsed)?parsed:0;};
const rows=value=>Array.isArray(value)?value:Array.isArray(value?.items)?value.items:[];
const scope=row=>({organization_id:row.organization_id,contact_key:row.contact_key});
const eligible=row=>row?.status==="pending"&&row?.dispatch_mode==="workflow_test";
export function asyncRecoveryStatus(row,now=Date.now()){
 if(!eligible(row))return {eligible:false,reason:"NOT_PENDING_ASYNC"};
 const issued=ms(row.dispatch_issued_at);
 if(!issued)return {eligible:false,reason:"MISSING_SIGNED_DISPATCH"};
 if(now-issued>ASYNC_RETRY_PROOF_LIFETIME_MS)return {eligible:false,reason:"SIGNATURE_EXPIRED"};
 const received=ms(row.received_at);
 if(!received||received>now||now-received<ASYNC_RETRY_MIN_AGE_MS)
  return {eligible:false,reason:"WAIT_FOR_QUIET"};
 const attempts=Math.max(0,Math.trunc(Number(row.dispatch_attempt_count)||0));
 if(attempts>=ASYNC_RETRY_MAX_ATTEMPTS)
  return {eligible:false,reason:"MAX_ATTEMPTS_REACHED"};
 return {eligible:true,reason:"SAFE_TO_EVALUATE",attempts};
}
export async function assertRecoveryContactClear(svc,row){
 const filter=scope(row);
 const [running,failed]=await Promise.all([
  svc.NexWhatsAppInbox.filter({...filter,status:"processing"},{limit:1}),
  svc.NexWhatsAppInbox.filter({...filter,status:"failed",last_error:"INBOX_RECONCILIATION_REQUIRED"},{limit:1})
 ]);
 if(rows(running).length)return {allowed:false,reason:"PROCESSING_MAY_BE_ACTIVE"};
 if(rows(failed).length)return {allowed:false,reason:"UNRESOLVED_FAILED_MESSAGE"};
 return {allowed:true,reason:"READY"};
}
export async function claimAsyncRecoveryAttempt(svc,row,{now=Date.now(),requireAge=false}={}){
 if(requireAge){
  const verdict=asyncRecoveryStatus(row,now);
  if(!verdict.eligible)return {allowed:false,reason:verdict.reason};
 }else if(!eligible(row)){
  return {allowed:false,reason:"NOT_PENDING_ASYNC"};
 }
 const age=asyncRecoveryStatus(row,now);
 if(!age.eligible&&["MISSING_SIGNED_DISPATCH","SIGNATURE_EXPIRED","MAX_ATTEMPTS_REACHED"].includes(age.reason))
  return {allowed:false,reason:age.reason};
 const attempts=Math.max(0,Math.trunc(Number(row.dispatch_attempt_count)||0));
 if(attempts>=ASYNC_RETRY_MAX_ATTEMPTS)
  return {allowed:false,reason:"MAX_ATTEMPTS_REACHED"};
 const gate=await assertRecoveryContactClear(svc,row);
 if(!gate.allowed)return gate;
 if(!row.updated_date)return {allowed:false,reason:"MISSING_VERSION"};
 const changed=await svc.NexWhatsAppInbox.updateMany({
  id:row.id,...scope(row),incoming_id:row.incoming_id,
  dispatch_mode:"workflow_test",status:"pending",updated_date:row.updated_date
 },{$set:{
  dispatch_attempt_count:attempts+1,
  dispatch_last_attempt_at:new Date(now).toISOString()
 }});
 if(changed?.updated!==1)return {allowed:false,reason:"CONCURRENT_ATTEMPT"};
 return {allowed:true,reason:"CLAIMED",attempts:attempts+1};
}
export async function listAsyncRecoveryCandidates(svc,organizationId,{now=Date.now()}={}){
 const matches=rows(await svc.NexWhatsAppInbox.filter({
  organization_id:organizationId,dispatch_mode:"workflow_test",status:"pending"
 },{sort:"-received_at",limit:ASYNC_BACKLOG_SAMPLE}));
 const candidates=matches.map(row=>{
  const status=asyncRecoveryStatus(row,now);
  const age=ms(row.received_at)?Math.floor(Math.max(0,now-ms(row.received_at))/1000):null;
  return {id:String(row.id||"").slice(0,120),received_at:String(row.received_at||"").slice(0,40),
   age_seconds:age,attempts:Math.max(0,Math.trunc(Number(row.dispatch_attempt_count)||0)),
   retry_eligible:status.eligible,reason:status.reason};
 });
 const counts={pending:candidates.length,eligible:candidates.filter(row=>row.retry_eligible).length,
  exhausted:candidates.filter(row=>row.reason==="MAX_ATTEMPTS_REACHED").length};
 return {counts,candidates,sample_partial:matches.length===ASYNC_BACKLOG_SAMPLE};
}

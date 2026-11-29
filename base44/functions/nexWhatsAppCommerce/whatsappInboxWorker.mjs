// Durable per-tenant WhatsApp inbox. Webhooks enqueue quickly; a Base44 workflow
// wakes the drain after a silence window. No provider token is ever persisted here.
import {orderInboundMessages,requiredQuietWait,shouldSuppressStaleReply,wait,WHATSAPP_MAX_BURST,WHATSAPP_QUIET_MS} from "./whatsappInboxModel.mjs";
import {staleProcessingLease,INBOX_RECONCILIATION_REQUIRED,classifyInboxError} from "./inboxRecoveryModel.mjs";
const rows=v=>Array.isArray(v)?v:Array.isArray(v?.items)?v.items:[];
const iso=()=>new Date().toISOString();
const stamp=v=>Date.parse(String(v||""))||0;
const fail=(message)=>{throw new Error(message);};
// One contact can have overlapping webhook requests. Do not query the Base44
// inbox every 650-750ms while each request waits for the same quiet window.
const WHATSAPP_BUSY_POLL_MS=2000;
const subject=(organizationId,contactKey)=>({organization_id:organizationId,contact_key:contactKey});
export async function enqueueWhatsApp(svc,input){
 const org=String(input.organization_id||""),contact=String(input.contact_key||""),id=String(input.incoming_id||"");
 if(!org||!contact||!id||!String(input.body||"").trim())fail("INBOX_INVALID");
 const existing=rows(await svc.NexWhatsAppInbox.filter({...subject(org,contact),incoming_id:id},{limit:3}));
 if(existing.length)return {duplicate:true,record:existing[0]};
 const signed=String(input.dispatch_mode||"")==="workflow_test";
 const dispatch=signed?{
  dispatch_mode:"workflow_test",
  dispatch_connection_id:String(input.dispatch_connection_id||"").slice(0,120),
  dispatch_issued_at:String(input.dispatch_issued_at||"").slice(0,45),
  dispatch_nonce:String(input.dispatch_nonce||"").slice(0,100),
  dispatch_proof:String(input.dispatch_proof||"").slice(0,64)
 }:{};
 const record=await svc.NexWhatsAppInbox.create({
  ...subject(org,contact),incoming_id:id,body:String(input.body).slice(0,1200),
  contact_phone:String(input.contact_phone||"").slice(0,18),
  customer_label:String(input.customer_label||"").slice(0,80),
  source_timestamp:Number(input.source_timestamp)||Date.now(),received_at:iso(),status:"pending",
  ...dispatch
 });
 return {duplicate:false,record};
}
export async function noteWhatsAppTyping(svc,{organization_id,contact_key,state}){
 if(!["composing","paused"].includes(state)||!organization_id||!contact_key)return false;
 const scope=subject(organization_id,contact_key);
 const current=rows(await svc.NexWhatsAppTypingState.filter(scope,{limit:3}));
 const now=iso();
 if(current.length){
  const latest=current.sort((a,b)=>stamp(b.last_event_at)-stamp(a.last_event_at))[0];
  const updated=await svc.NexWhatsAppTypingState.updateMany({...scope,id:latest.id,updated_date:latest.updated_date},
   {$set:{state,last_event_at:now}});
  return updated?.updated===1;
 }
 const doubleCheck=rows(await svc.NexWhatsAppTypingState.filter(scope,{limit:3}));
 if(doubleCheck.length)return false;
 await svc.NexWhatsAppTypingState.create({...scope,state,last_event_at:now});
 return true;
}
const relevant=async(svc,scope)=>rows(await svc.NexWhatsAppInbox.filter({...scope,status:{$in:["pending","processing"]}},{limit:100}));
const pendingOnly=list=>list.filter(row=>row.status==="pending");
const processingOnly=list=>list.filter(row=>row.status==="processing");
const unresolved=async(svc,scope)=>rows(await svc.NexWhatsAppInbox.filter({
 ...scope,status:"failed",last_error:INBOX_RECONCILIATION_REQUIRED
},{limit:1})).length>0;
const finish=async(svc,claimed,status,failureClass="")=>{
 const processedAt=iso();
 const results=await Promise.allSettled(claimed.map(entry=>
  svc.NexWhatsAppInbox.updateMany({
   id:entry.id,organization_id:entry.organization_id,contact_key:entry.contact_key,status:"processing"
  },{$set:{
   status,processed_at:processedAt,
   last_error:status==="failed"?INBOX_RECONCILIATION_REQUIRED:"",
   failure_class:status==="failed"?failureClass:"",
   // A failed customer message is retained in the admin-only inbox for manual
   // reconciliation, never automatically replayed. Successful rows are cleared.
   ...(status==="failed"?{}:{body:""}),
   customer_label:"",contact_phone:""
  }})
 ));
 return {ok:results.every(x=>x.status==="fulfilled"&&x.value?.updated===1)};
};
// runBatch and deliver are injected by the authenticated webhook handler;
// only runBatch may touch cart/checkout, and deliver is the sole WA sender.
export async function drainWhatsAppInbox(svc,{organizationId,contactKey,runBatch,deliver,
 maxWorkerWaitMs=18000,followupRound=0,sleep=wait,clock=Date.now}={}){
 if(!organizationId||!contactKey||typeof runBatch!=="function"||typeof deliver!=="function"||
  typeof sleep!=="function"||typeof clock!=="function")
  fail("INBOX_WORKER_INVALID");
 const scope=subject(organizationId,contactKey);
 const startedAt=clock();
 // Never process newer messages while an earlier ambiguous failure for this
 // contact awaits manual reconciliation. Checked only once per drain, not on
 // every quiet-window poll.
 if(await unresolved(svc,scope))return {status:"reconciliation_required",reason:"UNRESOLVED_FAILED_MESSAGE"};
 let list=[],pending=[],typing=[];
 while(true){
  list=await relevant(svc,scope);
  pending=orderInboundMessages(pendingOnly(list));
  if(!pending.length)return {status:"idle"};
  // Never race a previous worker on this contact, even when its AI call is slow.
  const processing=processingOnly(list);
  if(processing.some(row=>staleProcessingLease(row,clock()))){
   // A previously interrupted worker might have already created an order or
   // sent a WhatsApp reply. Never release/replay that lease automatically.
   return {status:"reconciliation_required",reason:"STALE_PROCESSING",pending:pending.length};
  }
  if(processing.length){
   const remaining=maxWorkerWaitMs-(clock()-startedAt);
   if(remaining<=0)return {status:"busy",pending:pending.length};
   await sleep(Math.min(WHATSAPP_BUSY_POLL_MS,remaining));continue;
  }
  typing=rows(await svc.NexWhatsAppTypingState.filter(scope,{limit:3}));
  const hold=requiredQuietWait(pending,typing,clock(),startedAt);
  // Re-evaluate on wake: new messages or typing events extend the quiet window.
  // Avoid a read storm by sleeping until quiet expires (capped by its 3.2s window).
  if(hold>0){await sleep(Math.min(hold,WHATSAPP_QUIET_MS));continue;}
  break;
 }
 if(pending.length>WHATSAPP_MAX_BURST)return {status:"overflow",pending:pending.length};
 // Compare-and-set claims on every message; a duplicate workflow cannot
 // process the same burst. The first row acts as the per-contact lease.
 const claimed=[];
 for(const entry of pending){
  const updated=await svc.NexWhatsAppInbox.updateMany(
   {...scope,id:entry.id,status:"pending",updated_date:entry.updated_date},
   {$set:{status:"processing",processing_started_at:iso()}});
  if(updated?.updated!==1){
   if(!claimed.length)return {status:"contended"};
   break;
  }
  claimed.push(entry);
 }
 if(!claimed.length)return {status:"idle"};
 const inbox=orderInboundMessages(claimed);
 const latest=inbox[inbox.length-1];
 const lastId=latest.incoming_id;
 try{
  const answer=await runBatch(inbox,lastId);
  // Duplicate webhooks after an acknowledged send may still be present.
  if(answer?.duplicate&&answer.sent){
   const completed=await finish(svc,claimed,"processed");
   return completed.ok?{status:"duplicate"}:
    {status:"reconciliation_required",reason:"DUPLICATE_ACK_NOT_PERSISTED"};
  }
  const after=await relevant(svc,scope);
  const suppress=shouldSuppressStaleReply(after,inbox.map(x=>x.incoming_id));
  // An actual created order MUST be acknowledged, even if another message
  // arrives while we generate the final receipt.
  if(suppress&&!answer?.createdOrder){
   const completed=await finish(svc,claimed,"processed");
   if(!completed.ok)return {status:"reconciliation_required",reason:"SUPERSEDED_ACK_NOT_PERSISTED"};
   // If the new-message workflow already woke while this worker held the
   // contact lock, let this worker drain the newer burst itself. Bounded.
   if(followupRound<2)return drainWhatsAppInbox(svc,{
    organizationId,contactKey,runBatch,deliver,maxWorkerWaitMs,followupRound:followupRound+1,sleep,clock
   });
   return {status:"superseded",pending:pendingOnly(after).length};
  }
  await deliver(answer,lastId,latest);
  const completed=await finish(svc,claimed,"processed");
  if(!completed.ok)return {status:"reconciliation_required",reason:"DELIVERY_ACK_NOT_PERSISTED"};
  return {status:"delivered",count:inbox.length};
 }catch(error){
  const category=classifyInboxError(error?.code||error?.message);
  // The checkout or WhatsApp send may have succeeded before this exception.
  // Preserve the original message for an authorized operator; never replay.
  const marked=await finish(svc,claimed,"failed",category);
  console.warn("nex_inbox_worker_failed",category);
  if(!marked.ok)throw Error("INBOX_RECONCILIATION_PERSIST_FAILED");
  return {status:"reconciliation_required",reason:"FAILED_MESSAGE",failure_class:category};
 }
}

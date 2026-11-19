// Durable per-tenant WhatsApp inbox. Webhooks enqueue quickly; a Base44 workflow
// wakes the drain after a silence window. No provider token is ever persisted here.
import {orderInboundMessages,requiredQuietWait,shouldSuppressStaleReply,wait,WHATSAPP_MAX_BURST,WHATSAPP_QUIET_MS} from "./whatsappInboxModel.mjs";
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
 const record=await svc.NexWhatsAppInbox.create({
  ...subject(org,contact),incoming_id:id,body:String(input.body).slice(0,1200),
  contact_phone:String(input.contact_phone||"").slice(0,18),
  customer_label:String(input.customer_label||"").slice(0,80),
  source_timestamp:Number(input.source_timestamp)||Date.now(),received_at:iso(),status:"pending"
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
const finish=async(svc,claimed,status,error="")=>{
 const processedAt=iso();
 await Promise.all(claimed.map(async entry=>{
  await svc.NexWhatsAppInbox.updateMany({id:entry.id,organization_id:entry.organization_id,contact_key:entry.contact_key,status:"processing"},
   {$set:{status,processed_at:processedAt,last_error:error,body:"",customer_label:"",contact_phone:""}}).catch(()=>undefined);
 }));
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
 let list=[],pending=[],typing=[];
 while(true){
  list=await relevant(svc,scope);
  pending=orderInboundMessages(pendingOnly(list));
  if(!pending.length)return {status:"idle"};
  // Never race a previous worker on this contact, even when its AI call is slow.
  if(processingOnly(list).length){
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
   await finish(svc,claimed,"processed");
   return {status:"duplicate"};
  }
  const after=await relevant(svc,scope);
  const suppress=shouldSuppressStaleReply(after,inbox.map(x=>x.incoming_id));
  // An actual created order MUST be acknowledged, even if another message
  // arrives while we generate the final receipt.
  if(suppress&&!answer?.createdOrder){
   await finish(svc,claimed,"processed");
   // If the new-message workflow already woke while this worker held the
   // contact lock, let this worker drain the newer burst itself. Bounded.
   if(followupRound<2)return drainWhatsAppInbox(svc,{
    organizationId,contactKey,runBatch,deliver,maxWorkerWaitMs,followupRound:followupRound+1,sleep,clock
   });
   return {status:"superseded",pending:pendingOnly(after).length};
  }
  await deliver(answer,lastId,latest);
  await finish(svc,claimed,"processed");
  return {status:"delivered",count:inbox.length};
 }catch(error){
  const code=String(error?.code||error?.message||"INBOX_FAILED").slice(0,70);
  // Do not automatically replay a confirmation: checkout may have committed.
  // Retain a scrubbed failed record for operator diagnosis.
  await finish(svc,claimed,"failed",code);
  console.warn("nex_inbox_worker_failed",code);
  throw error;
 }
}

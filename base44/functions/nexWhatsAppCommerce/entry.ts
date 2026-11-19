// Authenticated preview + verified UAZAPI inbound receiver.
// NO untrusted request may select a tenant and invoke service-role operations.
import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {freshDraft,quoteDraft} from "./commerceModel.mjs";
import {confirmedOrderMessage} from "./salesPlaybook.mjs";
import {hasApiKey,configuredModel} from "./openaiClient.mjs";
import {runAgentTurn,addAgentHistory,agentInstructions} from "./agentOrchestrator.mjs";
import {requestAgentToolPlan} from "./openaiAgentClient.mjs";
import {agentStateSummary} from "./agentRuntime.mjs";

import {decryptToken,providerJson,serverConfig} from "./uazapi-connection.mjs";
import {ownerAuthorized,items} from "./tenantAuth.mjs";
import {stableCheckoutRequestId} from "./checkoutIdempotency.mjs";
import {retryNonCheckoutSessionConflict} from "./sessionConflictRetry.mjs";
import {enqueueWhatsApp,noteWhatsAppTyping,drainWhatsAppInbox} from "./whatsappInboxWorker.mjs";
import {issueAsyncDispatch,verifyAsyncDispatch,ASYNC_DISPATCH_MODE} from "./asyncInboxDispatch.mjs";
import {claimAsyncRecoveryAttempt,listAsyncRecoveryCandidates,asyncRecoveryStatus} from "./asyncInboxRecovery.mjs";
import {summarizeInboxHealth} from "./inboxRecoveryModel.mjs";
import {listInboxIncidents,closeReviewedInboxIncident,listIncidentPendingBacklog,closeReviewedPendingInboxMessage} from "./inboxIncidentAdmin.mjs";
import {storeSalesBrief,politeFollowUp,PUBLIC_ORIGIN} from "./salesStrategy.mjs";
import {followupEligibility} from "./followUpPolicy.mjs";
import {canonicalBrazilianPhone,lookupCustomerOrders,customerOrdersSince,customerOrdersToday,safeOrderStatus} from "./orderLookup.mjs";
import {loadVerifiedCustomerProfile} from "./customerContext.mjs";
import {saveConfirmedCustomer} from "./customerMemoryWrites.mjs";
import {loadConversationMemory,recordDeliveredConversation} from "./conversationMemory.mjs";
import {handleCustomerIdentityMessage} from "./customerIdentityChanges.mjs";
import {isJuiceProduct,summarizeJuiceChoices} from "./juicePreparationLearning.mjs";
import {loadSalesPopularity} from "./salesPopularity.mjs";
import {explainPostSale,isUnfinishedCart} from "./postSaleSupport.mjs";
import {postSaleAction,processPostSale} from "./postSaleWorkflow.mjs";
import {orderStatusNotice,claimOrderStatusNotification,statusNotificationEligible} from "./orderStatusNotifications.mjs";
import {canNotifyOrderStatus} from "./statusPermissions.mjs";

const cleaned=(v,max=200)=>String(v??"").trim().slice(0,max);
const error=(code,status=400)=>Response.json({ok:false,error:code},{status,headers:{"cache-control":"no-store"}});
const ok=(payload)=>Response.json({ok:true,...payload},{headers:{"cache-control":"no-store"}});
const comparable=(v)=>String(v||"");
const equal=(left,right)=>{
 if(typeof left!=="string"||typeof right!=="string"||!left||!right||left.length!==right.length)return false;
 let value=0;for(let i=0;i<left.length;i++)value|=left.charCodeAt(i)^right.charCodeAt(i);
 return value===0;
};
const number=(v)=>String(v??"").replace(/\D/g,"").slice(0,15);
const matchesTestPhone=(actual,configured)=>{
 const a=number(actual),b=number(configured);
 if(a===b&&a.length>=12)return true;
 // WhatsApp sometimes represents a Brazilian mobile number with or without
 // the ninth digit after country code + DDD. Match only that precise variant.
 const long=a.length===13?a:b.length===13?b:"";
 const short=a.length===12?a:b.length===12?b:"";
 return Boolean(long&&short&&long.startsWith("55")&&short.startsWith("55")&&long.slice(0,4)===short.slice(0,4)&&long[4]==="9"&&long.slice(5)===short.slice(4));
};
const phoneFromMessage=(message)=>{
 const candidates=[message?.sender_pn,message?.chatid,message?.sender,message?.senderPhone];
 for(const entry of candidates){
  if(typeof entry!=="string")continue;
  if(entry.includes("@lid")||entry.includes("@g.us")||entry.includes("@newsletter"))continue;
  const digits=number(entry);
  if(digits.length===12||digits.length===13)return digits;
  if(digits.length===10||digits.length===11)return "55"+digits;
 }
 return "";
};
const freshText=(message,now=Date.now())=>{
 const ts=Number(message?.messageTimestamp||0);
 // An event without a timestamp cannot be proven recent. Never replay historic
 // messages when a new webhook is enabled; UAZAPI sends Unix milliseconds.
 return Number.isFinite(ts) && ts>0 && Math.abs(now-ts)<12*60*1000;
};
const validJid=(value)=>{
 const text=String(value||"");
 return text.length>=14&&text.length<160&&/^[0-9]{10,15}@(s\.whatsapp\.net|lid)$/.test(text);
};
const isIgnored=(envelope)=>{
 const msg=envelope?.message;
 if(envelope?.EventType!=="messages"||!msg||msg.fromMe===true||msg.wasSentByApi===true||msg.isGroup===true||msg.isNewsletter===true)return true;
 if(typeof msg.text!=="string"||!msg.text.trim()||msg.text.length>1200)return true;
 if(!validJid(msg.chatid)||!freshText(msg))return true;
 return false;
};
export async function webhookKey(secret,conn,organization){
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=await crypto.subtle.sign("HMAC",key,encoder.encode("nextdelivery:nex:wa:v1:"+organization+":"+conn.id));
 return Array.from(new Uint8Array(signature)).map(n=>n.toString(16).padStart(2,"0")).join("");
}
const profileFallback={display_name:"Lia",tone:"natural",short_replies:true,use_emojis:true};
const unique=async(entity,query)=>{
 const rows=items(await entity.filter(query,{limit:3}));
 if(rows.length>1)throw new Error("DUPLICATE_TENANT_RECORD");
 return rows[0]||null;
};
async function loadContext(svc,org,phone){
 const [store,profile,products,groups,categories,zones]=await Promise.all([
  unique(svc.StoreProfile,{organization_id:org}),
  unique(svc.NexProfile,{organization_id:org}),
  svc.Product.filter({organization_id:org},{limit:500}),
  svc.ComplementGroup.filter({organization_id:org},{limit:200}),
  svc.ProductCategory.filter({organization_id:org},{limit:200}),
  svc.DeliveryZone.filter({organization_id:org,active:true},{limit:200}),
 ]);
 if(!store)throw new Error("STORE_NOT_CONFIGURED");
 const customerProfile=phone?await loadVerifiedCustomerProfile(svc.Customer,org,phone,items(zones),svc.CustomerAddress,svc.NativeOrder):null;
 return {store,profile:profile||profileFallback,customerProfile,
  products:items(products).filter(item=>store.business_vertical==="services"?item.item_kind==="service":item.item_kind!=="service"),
  groups:items(groups),
  categories:items(categories),zones:items(zones),phone};
}
async function persistSession(svc,org,channel,contact,previous,result,requestId,customerLabel,customerPhone=""){
 const patch={stage:result.stage,draft:result.draft||freshDraft(),
  last_incoming_id:requestId,last_sent_incoming_id:"",last_reply:cleaned(result.reply,2600),last_message_at:new Date().toISOString(),last_error:"",
  ...(channel==="whatsapp"&&canonicalBrazilianPhone(customerPhone)?{contact_phone:canonicalBrazilianPhone(customerPhone)}:{})};
 if(previous){
  const changed=await svc.NexCommerceSession.updateMany(
   {id:previous.id,organization_id:org,channel,contact_key:contact,status:"open",updated_date:previous.updated_date},
   {$set:patch});
  if(changed?.updated!==1)throw new Error("SESSION_VERSION_CONFLICT");
  return previous.id;
 }
 const again=items(await svc.NexCommerceSession.filter({organization_id:org,channel,contact_key:contact,status:"open"},{limit:2}));
 if(again.length)throw new Error("SESSION_VERSION_CONFLICT");
 const created=await svc.NexCommerceSession.create({
  organization_id:org,channel,contact_key:contact,customer_label:cleaned(customerLabel,80),
  status:"open",...patch});
 return created.id;
}
async function runTurn(svc,b44,org,contact,channel,requestId,message,customerLabel,mode,phone){
 const conversation=await unique(svc.NexCommerceSession,{organization_id:org,channel,contact_key:contact,status:"open"});
 if(requestId&&conversation?.last_incoming_id===requestId)return {duplicate:true,reply:conversation.last_reply||"",sessionId:conversation.id,sent:conversation.last_sent_incoming_id===requestId};
 const ctx=await loadContext(svc,org,phone);
 // Recover a bounded, tenant-scoped context. The full delivered transcript
 // is stored independently of a short-lived checkout session.
 ctx.conversationMemory=await loadConversationMemory(svc,{
  organizationId:org,channel,contactKey:contact,
  message:Array.isArray(message)?message.at(-1)?.text||"":message
 });
 const lastActivity=Date.parse(String(conversation?.last_message_at||""));
 const expired=Number.isFinite(lastActivity)&&Date.now()-lastActivity>2*60*60*1000;
 const stageBefore=expired?"start":conversation?.stage||"start";
 const priorDraft=expired?{...freshDraft(),followup_opt_out:Boolean(conversation?.draft?.followup_opt_out)}:conversation?.draft||freshDraft();
 // Read bounded, tenant-scoped sales evidence only near an actual upsell.
 // Ranking is advisory and the authoritative active catalog still controls
 // availability and prices at each turn.
 if(["cart"].includes(stageBefore)&&Array.isArray(priorDraft.cart)&&priorDraft.cart.length&&
  !priorDraft.upsell_shown){
  ctx.salesPopularity=await loadSalesPopularity(svc,org);
 }
 // Learn defaults only from tenant-scoped, already recorded orders.
 // One bounded read when choosing a juice flavor; no writes or generated prices.
 const pendingProduct=ctx.products.find(p=>String(p.id)===String(priorDraft?.pending?.product_id||""));
 const pendingFlavorChosen=(priorDraft?.pending?.selections||[]).some(selection=>
  ctx.groups.some(group=>String(group.id)===String(selection.group_id)&&/sabor/i.test(group.name)));
 if(["complement","complement_pair"].includes(stageBefore)&&isJuiceProduct(pendingProduct)&&!pendingFlavorChosen){
  try{
   const recent=items(await svc.NativeOrder.filter({
    organization_id:org,status:{$in:["received","preparing","ready","out_for_delivery","completed"]}
   },{sort:"-created_date",limit:160}));
   ctx.juiceLearning=summarizeJuiceChoices(recent,ctx.groups,ctx.products);
  }catch{
   ctx.juiceLearning={}; // Never delay checkout or guess a paid option on lookup failure.
  }
 }

 // Each actual inbound message keeps its order and history. Suppress intermediate
 // replies; only the final verified checkout state is sent to the customer.
 const inbound=(Array.isArray(message)?message:[{id:requestId,text:message}])
  .filter(row=>row&&typeof row.text==="string"&&row.text.trim()).slice(0,15);
 if(!inbound.length)throw Error("EMPTY_INBOUND_BATCH");
 let previous={stage:stageBefore,draft:priorDraft,last_reply:conversation?.last_reply||""};
 let result=null,createdOrder=false;
 for(let index=0;index<inbound.length;index++){
  const text=inbound[index].text;
  let agent;
  // Name changes require explicit WhatsApp confirmation. Moving a phone number
  // requires independent proof from the new WhatsApp number.
  if(channel==="whatsapp"){
   try{
    const identity=await handleCustomerIdentityMessage({
     svc,organizationId:org,phone,message:text,
     stage:previous.stage,draft:previous.draft,mode
    });
    if(identity?.handled)agent={result:identity.result,engine:"agent_tool",action:"verified_profile"};
   }catch(failure){
    // Profile maintenance must never accidentally continue to checkout after a
    // failed write, nor crash the WhatsApp inbox's normal order processing.
    console.warn("nex_customer_identity_failed",cleaned(failure?.name||"ERROR",40));
    agent={result:{stage:previous.stage,draft:previous.draft,shouldCreate:false,
     reply:"Não consegui confirmar essa atualização agora. Nenhuma nova compra foi registrada. A equipe pode ajudar."},
     engine:"agent_tool",action:"profile_update_failed"};
   }
  }
  // Post-sale changes use a verified backend operation, not a model-selected
  // intent. Keep the working cart/checkout and inbox sequencing unchanged.
  if(!agent&&channel==="whatsapp"&&!isUnfinishedCart(previous.stage,previous.draft)&&
    (previous.draft?.post_sale_pending||postSaleAction(text))){
   let orders;
   try{orders=await lookupCustomerOrders(svc.NativeOrder,{organizationId:org,phone});}
   catch{orders={verified:false,orders:[]};}
   const priorProposal=conversation?.draft?.post_sale_pending;
   const presented=Boolean(priorProposal&&
    conversation?.last_sent_incoming_id===conversation?.last_incoming_id&&
    (priorProposal.action==="cancel_request"||(priorProposal.total!==null&&priorProposal.total!==undefined&&Number.isFinite(Number(priorProposal.total)))));
   const allowMutation=presented&&index===inbound.length-1;
   const post=await processPostSale({svc,ctx,org,phone,message:text,previous,verifiedOrders:orders,mode,allowMutation});
   if(post?.handled){
    const next=post.result;
    next.draft={...previous.draft,...next.draft};
    agent={result:next,engine:"agent_tool",action:"verified_post_sale"};
   }
  }
  if(!agent)agent=await runAgentTurn({
   ctx,previous,message:text,mode,
   key:Deno.env.get("NEXTDELIVERY_OPENAI_API_KEY")||"",
   model:Deno.env.get("NEXTDELIVERY_OPENAI_MODEL")||"",
   resolveOrderStatus:async({kind="status"}={})=>{
    if(channel!=="whatsapp"||!phone)return "Para consultar com segurança, preciso que fale pelo WhatsApp usado no pedido.";
    try{
     const found=await lookupCustomerOrders(svc.NativeOrder,{organizationId:org,phone});
     const orders=found.verified?customerOrdersToday(found.orders,phone,Date.now(),ctx.store.business_timezone):[];
     return explainPostSale({kind,order:orders[0]||null,verified:found.verified,store:ctx.store});
    }catch{
     return "Não consegui consultar o status agora. Não alterei nenhum pedido. A equipe da loja pode conferir. 🙏";
    }
   }
  });
  result=agent.result;
  if(agent.engine!=="agent_tool")console.warn("nex_wa_agent_diagnostic",agent.reason||"AI_UNAVAILABLE");
  if(channel==="whatsapp"&&result.stage==="product"&&String(result.reply||"").includes(PUBLIC_ORIGIN+"/")){
   result.draft={...result.draft,menu_link_shared:true,menu_link_intent_at:new Date().toISOString(),followup_sent_for:""};
  }
  if(ctx.profile?.use_emojis===false)result.reply=String(result.reply||"").replace(/\p{Extended_Pictographic}/gu,"").replace(/\uFE0F/g,"").trim();
  // Never submit an order if the customer continued writing after CONFIRMAR:
  // their newer message may be a correction, so require a fresh final review.
  if(result.shouldCreate&&index!==inbound.length-1){
   result.shouldCreate=false;result.request=undefined;result.stage="review";
   result.reply="Recebi outra mensagem após sua confirmação. Vou manter a comanda para revisar; confirme novamente apenas quando estiver correta.";
  }
  if(result.shouldCreate){
   result.request.client_request_id = result.draft.request_id =
    conversation?.draft?.request_id || await stableCheckoutRequestId({
     organizationId:org,contactKey:contact,sessionId:conversation?.id,
     checkoutAnchor:conversation?.last_incoming_id
    });
   try{
    if(!result.request?.client_request_id)throw new Error("ORDER_KEY_MISSING");
    const processed=await b44.asServiceRole.functions.invoke("createNativeOrder",result.request);
    const response=processed?.data||processed;
    if(!response?.ok||!response.order_id)throw new Error(response?.error||"ORDER_NOT_CONFIRMED");
    try{result.reply=confirmedOrderMessage(result.draft,{...ctx,quote:quoteDraft},response);}
    catch{
     result.reply="✅ *PEDIDO REGISTRADO*\n\nComanda #"+
      String(response.order_number||response.order_id).slice(-6).toUpperCase()+
      "\n\nTotal: "+new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(response.total||0))+
      "\n\nSeu pedido foi registrado. Aviso quando a loja aceitar! 😊";
    }
    if(channel==="whatsapp"&&mode==="live"&&phone){
     try{
      const saved=await saveConfirmedCustomer({svc,organizationId:org,phone,
       draft:result.draft,orderId:response.order_id,store:ctx.store});
      if(!saved.saved)console.warn("nex_customer_memory_skipped",saved.reason||"UNKNOWN");
     }catch(e){
      // An order was committed; a customer-memory error must not cause a retry
      // of createNativeOrder or falsely claim that the order failed.
      console.warn("nex_customer_memory_failed",String(e?.name||"ERROR").slice(0,30));
     }
    }
    result.stage="done";result.draft={...freshDraft(),followup_opt_out:Boolean(priorDraft.followup_opt_out)};
    createdOrder=true;
   }catch(failure){
    result.stage="review";
    result.reply="Não consegui confirmar o pedido no sistema agora. Não considere a compra registrada.\n"+
     "Envie *CONFIRMAR* para tentar novamente ou solicite atendimento humano.";
    console.warn("nex_commerce_checkout_failed",failure?.name||"unknown");
   }
  }
  result.draft={...result.draft,agent_history:addAgentHistory(previous.draft?.agent_history,text,result.reply)};
  previous={stage:result.stage,draft:result.draft,last_reply:result.reply};
 }
 const sessionId=await persistSession(svc,org,channel,contact,conversation,result,requestId,customerLabel,phone);
 return {duplicate:false,reply:result.reply,stage:result.stage,sessionId,sent:false,createdOrder,
  inbound:inbound.map(row=>({id:row.id,text:row.text})),previousReply:conversation?.last_reply||"",
  stageBefore,stageAfter:result.stage};
}
async function handlePreview(req,body,b44){
 const user=await b44.auth.me().catch(()=>null);
 const org=cleaned(body?.organization_id,120);
 if(!user||!org)return error("LOGIN_REQUIRED",401);
 if(!(await ownerAuthorized(b44,user,org)))return error("FORBIDDEN",403);
 const svc=b44.asServiceRole.entities;
 if(body.action==="agent_status"){
  const key=Deno.env.get("NEXTDELIVERY_OPENAI_API_KEY")||"";
  const model=configuredModel(Deno.env.get("NEXTDELIVERY_OPENAI_MODEL"));
  if(!hasApiKey(key))return ok({configured:false,responding:false,reason:"OPENAI_NOT_CONFIGURED",model});
  try{
   const ctx=await loadContext(svc,org,"");
   const plan=await requestAgentToolPlan({
    key,model,
    instructions:agentInstructions(ctx,{mode:"test"}),
    history:[],message:"Oi",
    state:agentStateSummary(ctx,"start",freshDraft())
   });
   return ok({configured:true,responding:true,toolReady:Boolean(plan.call),model});
  }catch(e){
   return ok({configured:true,responding:false,reason:cleaned(e?.code||"OPENAI_UNKNOWN",60),model});
  }
 }
 if(body.action==="sales_brief"){
  const ctx=await loadContext(svc,org,"");
  return ok({brief:storeSalesBrief(ctx)});
 }
 const contact="preview:"+cleaned(user.email,180).toLowerCase();
 if(body.action==="reset_preview"){
  const existing=await unique(svc.NexCommerceSession,{organization_id:org,channel:"preview",contact_key:contact,status:"open"});
  if(existing){
   await svc.NexCommerceSession.updateMany({id:existing.id,organization_id:org,status:"open",updated_date:existing.updated_date},{$set:{status:"closed"}});
  }
  return ok({reset:true});
 }
 if(body.action==="preview_history"){
  const existing=await unique(svc.NexCommerceSession,{organization_id:org,channel:"preview",contact_key:contact,status:"open"});
  return ok({stage:existing?.stage||"start",lastReply:existing?.last_reply||"",hasDraft:Boolean(existing)});
 }
 if(body.action!=="preview")return error("INVALID_ACTION");
 const message=cleaned(body.message,1200);
 if(!message)return error("MESSAGE_REQUIRED");
 const result=await runTurn(svc,b44,org,contact,"preview",cleaned(body.request_id,150)||crypto.randomUUID(),message,"Simulação","test","");
 if(!result.duplicate)try{
  await recordDeliveredConversation(svc,{organizationId:org,channel:"preview",contactKey:contact,
   inbound:result.inbound,reply:result.reply,outboundId:result.inbound?.at(-1)?.id,
   previousReply:result.previousReply,stageBefore:result.stageBefore,stageAfter:result.stageAfter});
 }catch{console.warn("nex_conversation_memory_write_failed","PREVIEW");}
 return ok({reply:result.reply,stage:result.stage,duplicate:result.duplicate,simulated:true});
}
async function handleWebhook(req,envelope,b44){
 // Reject without disclosing whether an instance/tenant exists.
 const uri=new URL(req.url);
 const org=cleaned(uri.searchParams.get("org"),120);
 const key=cleaned(uri.searchParams.get("key"),100);
 if(!org||!/^[a-zA-Z0-9_-]{2,120}$/.test(org)||!key)return error("UNAUTHORIZED",401);
 const cfg=serverConfig(k=>Deno.env.get(k)||"");
 if(!cfg.encryptionKey||cfg.encryptionKey.length<32||!cfg.serverConfigured)return error("UNAVAILABLE",503);
 const svc=b44.asServiceRole.entities;
 const conn=await unique(svc.NexWhatsAppConnection,{organization_id:org,active:true});
 if(!conn||conn.status!=="connected")return error("UNAUTHORIZED",401);
 const expected=await webhookKey(cfg.encryptionKey,conn,org);
 if(!equal(key,expected))return error("UNAUTHORIZED",401);
 const instanceToken=await decryptToken(conn,cfg.encryptionKey);
 if(!equal(String(envelope?.token||""),instanceToken)||(envelope?.instanceName&&!equal(String(envelope.instanceName),String(conn.instance_name||""))))
  return error("UNAUTHORIZED",401);
 if(!["test","live"].includes(conn.automation_mode))return ok({ignored:true,reason:"AUTOMATION_PAUSED"});
 if(envelope.EventType==="presence"){
  const event=envelope.event||{};
  const contact=cleaned(event.chatid||event.Chat,170);
  const state=String(event.State||"").toLowerCase().trim();
  if(event.IsGroup===true||event.IsFromMe===true||!validJid(contact)||!["composing","paused"].includes(state))
   return ok({ignored:true,reason:"PRESENCE_NOT_ACTIONABLE"});
  const phone=phoneFromMessage({sender_pn:event.sender_pn,chatid:contact,sender:event.Sender});
  if(!phone)return ok({ignored:true,reason:"SENDER_UNRESOLVED"});
  if(conn.automation_mode==="test"&&!matchesTestPhone(phone,conn.test_phone))
   return ok({ignored:true,reason:"OUTSIDE_TEST_PHONE"});
  await noteWhatsAppTyping(svc,{organization_id:org,contact_key:contact,state});
  return ok({presenceRecorded:true});
 }
 if(isIgnored(envelope))return ok({ignored:true});
 const message=envelope.message;
 const senderPhone=phoneFromMessage(message);
 if(!senderPhone)return ok({ignored:true,reason:"SENDER_UNRESOLVED"});
 if(conn.automation_mode==="test"&&!matchesTestPhone(senderPhone,conn.test_phone))
  return ok({ignored:true,reason:"OUTSIDE_TEST_PHONE"});
 const id=cleaned(message.messageid||message.id,200);
 if(!id)return ok({ignored:true,reason:"MISSING_ID"});
 const contact=cleaned(message.chatid,170);
 // Safety rollout: keep the existing live response path until this tenant
 // has tested and opted in to the new durable inbox. Rollback is one toggle.
 if(conn.debounce_enabled===false){
  const reply=await retryNonCheckoutSessionConflict(
   ()=>runTurn(svc,b44,org,contact,"whatsapp",id,message.text,message.senderName||"",
    conn.automation_mode==="live"?"live":"test",senderPhone),
   {message:message.text,maxRetries:1}
  );
  if(reply.duplicate&&reply.sent)return ok({duplicate:true,alreadyDelivered:true});
  try{
   await providerJson(fetch,cfg.baseUrl,"/send/text",{
    method:"POST",token:instanceToken,
    body:{number:contact,text:cleaned(reply.reply,3500),linkPreview:false,delay:400}
   });
   const now=new Date().toISOString();
   await svc.NexCommerceSession.updateMany(
    {id:reply.sessionId,organization_id:org,channel:"whatsapp",contact_key:contact,last_incoming_id:id},
    {$set:{last_sent_incoming_id:id,last_sent_at:now}}
   ).catch(()=>undefined);
   try{
    await recordDeliveredConversation(svc,{organizationId:org,channel:"whatsapp",contactKey:contact,
     inbound:reply.inbound,reply:reply.reply,outboundId:id,previousReply:reply.previousReply,
     stageBefore:reply.stageBefore,stageAfter:reply.stageAfter});
   }catch{console.warn("nex_conversation_memory_write_failed","DIRECT");}
   await svc.NexWhatsAppConnection.updateMany({id:conn.id,organization_id:org,active:true},
    {$set:{last_inbound_at:now,last_outbound_at:now,last_automation_error:"",
     ...(conn.automation_mode==="test"?{test_message_received_at:now,test_reply_sent_at:now,
      ...(reply.stage==="done"?{test_order_completed_at:now}:{})}:{})}}
   ).catch(()=>undefined);
   return ok({delivered:true,debounceEnabled:false});
  }catch(sendError){
   const code=sendError?.code||"SEND_FAILED";
   await svc.NexWhatsAppConnection.updateMany({id:conn.id,organization_id:org,active:true},
    {$set:{last_automation_error:cleaned(code,60),last_inbound_at:new Date().toISOString()}}).catch(()=>undefined);
   console.warn("nex_commerce_send_failed",cleaned(code,60));
   return error("SEND_FAILED",502);
  }
 }
 // Opt-in test path: record the message and return immediately. The entity
 // workflow wakes after the quiet window and uses a short-lived HMAC proof.
 // No production tenant changes behavior until staging verifies the scheduler.
 const asyncTest=conn.async_dispatch_enabled===true&&conn.automation_mode==="test";
 const signed=asyncTest?await issueAsyncDispatch(cfg.encryptionKey,{
  organization_id:org,contact_key:contact,incoming_id:id,dispatch_connection_id:conn.id
 }):{};
 const queued=await enqueueWhatsApp(svc,{
  organization_id:org,contact_key:contact,incoming_id:id,
  body:message.text,customer_label:message.senderName||"",
  contact_phone:senderPhone,source_timestamp:Number(message.messageTimestamp)||Date.now(),
  ...signed
 });
 if(asyncTest){
  // A duplicate webhook must never migrate or reprocess a record created by
  // the older synchronous path. Only the original signed create event is run.
  const validQueued=queued.record?.dispatch_mode===ASYNC_DISPATCH_MODE;
  return ok({queued:!queued.duplicate,duplicate:queued.duplicate,
   processing:validQueued?(queued.duplicate?"already_queued":"awaiting_workflow"):"already_handled"});
 }
 // Current synchronous behavior is preserved for every existing connection.
 const outcome=await processWhatsAppInbox(svc,b44,org,contact,conn,cfg,queued.record);
 if(outcome.status==="overflow")return error("INBOX_OVERFLOW",503);
 if(outcome.status==="busy")console.warn("nex_inbox_contact_busy",org);
 return ok({queued:!queued.duplicate,duplicate:queued.duplicate,
  processing:outcome.status,count:outcome.count||0});
}
// Work directly in the authenticated webhook: the workflow scheduler can be
// unavailable on low-credit workspaces. This is the primary processing path.
async function processWhatsAppInbox(svc,b44,org,contact,conn,cfg,source){
 const output=await drainWhatsAppInbox(svc,{
  organizationId:org,contactKey:contact,
  runBatch:async(batch,lastId)=>{
   const phone=String(batch.find(x=>x.contact_phone)?.contact_phone||source.contact_phone||"");
   if(conn.automation_mode==="test"&&!matchesTestPhone(phone,conn.test_phone))
    return {duplicate:true,sent:true};
   const messages=batch.map(x=>({id:x.incoming_id,text:x.body}));
   return retryNonCheckoutSessionConflict(
    ()=>runTurn(svc,b44,org,contact,"whatsapp",lastId,messages,
     batch[0]?.customer_label||"",conn.automation_mode==="live"?"live":"test",phone),
    {message:messages[messages.length-1]?.text||"",maxRetries:2}
   );
  },
  deliver:async(answer,lastId)=>{
   if(!answer?.reply||!answer?.sessionId)throw Error("INBOX_REPLY_MISSING");
   const token=await decryptToken(conn,cfg.encryptionKey);
   await providerJson(fetch,cfg.baseUrl,"/send/text",{
    method:"POST",token,body:{number:contact,text:cleaned(answer.reply,3500),linkPreview:false,delay:400}
   });
   const now=new Date().toISOString();
   await svc.NexCommerceSession.updateMany(
    {id:answer.sessionId,organization_id:org,channel:"whatsapp",contact_key:contact,last_incoming_id:lastId},
    {$set:{last_sent_incoming_id:lastId,last_sent_at:now}}
   );
   try{
    await recordDeliveredConversation(svc,{organizationId:org,channel:"whatsapp",contactKey:contact,
     inbound:answer.inbound,reply:answer.reply,outboundId:lastId,previousReply:answer.previousReply,
     stageBefore:answer.stageBefore,stageAfter:answer.stageAfter});
   }catch{console.warn("nex_conversation_memory_write_failed","INBOX");}
   await svc.NexWhatsAppConnection.updateMany(
    {id:conn.id,organization_id:org,active:true},
    {$set:{last_inbound_at:now,last_outbound_at:now,last_automation_error:"",
     ...(conn.automation_mode==="test"?{test_message_received_at:now,test_reply_sent_at:now,
      ...(answer.stage==="done"?{test_order_completed_at:now}:{})}:{})}}
   ).catch(()=>undefined);
  }
 });
 return output;
}
// Read-only, tenant-scoped operational health endpoint. Never returns message
// text, phone numbers, contact identifiers, provider credentials or raw errors.
async function handleInboxHealth(body,b44){
 const user=await b44.auth.me().catch(()=>null);
 if(!user)return error("LOGIN_REQUIRED",401);
 const org=cleaned(body.organization_id,120);
 if(!/^[A-Za-z0-9_-]{2,120}$/.test(org))return error("INVALID_ORGANIZATION");
 if(!(await ownerAuthorized(b44,user,org)))return error("FORBIDDEN",403);
 const found=items(await b44.asServiceRole.entities.NexWhatsAppInbox.filter({
  organization_id:org,status:{$in:["pending","processing","failed"]}
 },{sort:"-received_at",limit:200}));
 return ok({health:summarizeInboxHealth(found),sample_partial:found.length===200});
}
// Administrative incident reconciliation. Authorization is re-evaluated on
// every call. No endpoint here sends WhatsApp, starts a worker, or creates orders.
async function inboxReviewAuth(b44,body){
 const user=await b44.auth.me().catch(()=>null);
 if(!user)return {error:"LOGIN_REQUIRED",status:401};
 const org=cleaned(body.organization_id,120);
 if(!/^[A-Za-z0-9_-]{2,120}$/.test(org))return {error:"INVALID_ORGANIZATION",status:400};
 if(!(await ownerAuthorized(b44,user,org)))return {error:"FORBIDDEN",status:403};
 return {org,user};
}
async function handleInboxIncidentList(body,b44){
 const auth=await inboxReviewAuth(b44,body);
 if(auth.error)return error(auth.error,auth.status);
 const result=await listInboxIncidents(b44.asServiceRole.entities,auth.org);
 return ok(result);
}
async function handleInboxIncidentClose(body,b44){
 const auth=await inboxReviewAuth(b44,body);
 if(auth.error)return error(auth.error,auth.status);
 const outcome=await closeReviewedInboxIncident(b44.asServiceRole.entities,{
  organizationId:auth.org,inboxId:cleaned(body.inbox_id,120),operator:auth.user,
  decision:body.decision
 });
 return outcome.ok?ok({closed:true,no_replay:true,audit_id:outcome.audit_id}):
  error(outcome.code,outcome.status);
}
async function handleInboxPendingList(body,b44){
 const auth=await inboxReviewAuth(b44,body);
 if(auth.error)return error(auth.error,auth.status);
 const outcome=await listIncidentPendingBacklog(b44.asServiceRole.entities,{
  organizationId:auth.org,blockerId:cleaned(body.blocker_id,120)
 });
 return outcome.ok?ok({blocker_id:outcome.blocker_id,pending:outcome.pending,
  sample_partial:outcome.sample_partial,has_processing:outcome.has_processing}):
  error(outcome.code,outcome.status);
}
async function handleInboxPendingClose(body,b44){
 const auth=await inboxReviewAuth(b44,body);
 if(auth.error)return error(auth.error,auth.status);
 const outcome=await closeReviewedPendingInboxMessage(b44.asServiceRole.entities,{
  organizationId:auth.org,blockerId:cleaned(body.blocker_id,120),
  pendingId:cleaned(body.pending_id,120),operator:auth.user,decision:body.decision
 });
 return outcome.ok?ok({closed:true,no_replay:true,audit_id:outcome.audit_id}):
  error(outcome.code,outcome.status);
}
// Workflow-only executor. Never trust the tenant, contact, or current mode
// from an unauthenticated request; re-read the signed record and connection.
async function handleAsyncInboxDrain(body,b44){
 const org=cleaned(body.organization_id,120);
 const inboxId=cleaned(body.inbox_id,120);
 const proof=cleaned(body.dispatch_proof,64);
 if(!/^[A-Za-z0-9_-]{2,120}$/.test(org)||!inboxId||
  !/^[a-f0-9]{64}$/.test(proof))return error("ASYNC_DISPATCH_DENIED",403);
 const svc=b44.asServiceRole.entities;
 const source=await svc.NexWhatsAppInbox.get(inboxId).catch(()=>null);
 if(!source||source.organization_id!==org||
  source.dispatch_mode!==ASYNC_DISPATCH_MODE||!validJid(source.contact_key))
  return error("ASYNC_DISPATCH_DENIED",403);
 if(source.status!=="pending")return ok({skipped:true,reason:"ALREADY_HANDLED"});
 const conn=await unique(svc.NexWhatsAppConnection,{organization_id:org,active:true});
 if(!conn||conn.status!=="connected"||conn.automation_mode!=="test"||
  conn.async_dispatch_enabled!==true||conn.debounce_enabled===false||
  !matchesTestPhone(source.contact_phone,conn.test_phone))
  return error("ASYNC_DISPATCH_DENIED",403);
 const cfg=serverConfig(k=>Deno.env.get(k)||"");
 if(!cfg.serverConfigured||cfg.encryptionKey.length<32)
  return error("ASYNC_DISPATCH_UNAVAILABLE",503);
 if(!await verifyAsyncDispatch(cfg.encryptionKey,source,proof,conn.id))
  return error("ASYNC_DISPATCH_DENIED",403);
 // Both the primary event and independent watchdogs must acquire a persisted
 // CAS attempt claim. Fail closed when the contact might still be processing.
 const claim=await claimAsyncRecoveryAttempt(svc,source,{
  requireAge:body.retry==="watchdog"||body.retry==="manual"
 });
 if(!claim.allowed)return ok({skipped:true,reason:claim.reason});
 const output=await processWhatsAppInbox(svc,b44,org,source.contact_key,conn,cfg,source);
 if(output.status==="overflow")return error("INBOX_OVERFLOW",503);
 return ok({processing:output.status,count:output.count||0});
}
// Tenant-scoped, read-only monitor. The HMAC is deliberately never returned.
async function handleAsyncPendingHealth(body,b44){
 const auth=await inboxReviewAuth(b44,body);
 if(auth.error)return error(auth.error,auth.status);
 const state=await listAsyncRecoveryCandidates(b44.asServiceRole.entities,auth.org);
 return ok(state);
}
// A human recovery action is test-only and requires deliberate UI confirmation.
// Derive the HMAC from the stored inbox row, never from an untrusted browser.
async function handleManualAsyncRecovery(body,b44){
 const auth=await inboxReviewAuth(b44,body);
 if(auth.error)return error(auth.error,auth.status);
 if(body.confirm_test_recovery!==true)return error("EXPLICIT_CONFIRMATION_REQUIRED",400);
 const inboxId=cleaned(body.inbox_id,120);
 if(!inboxId)return error("INBOX_ID_REQUIRED",400);
 const svc=b44.asServiceRole.entities;
 const row=await svc.NexWhatsAppInbox.get(inboxId).catch(()=>null);
 if(!row||row.organization_id!==auth.org)return error("INBOX_NOT_FOUND",404);
 const status=asyncRecoveryStatus(row);
 if(!status.eligible)return ok({skipped:true,reason:status.reason});
 // handleAsyncInboxDrain re-checks tenant, current connection, test number,
 // HMAC, worker activity, unresolved incidents, and CAS attempt counters.
 return handleAsyncInboxDrain({
  organization_id:auth.org,inbox_id:inboxId,
  dispatch_proof:row.dispatch_proof,retry:"manual"
 },b44);
}
async function handleInboxDrain(body,b44){
 const user=await b44.auth.me().catch(()=>null);
 if(!user||user.role!=="admin")return error("FORBIDDEN",403);
 const inboxId=cleaned(body.inbox_id,120);
 if(!inboxId)return error("INBOX_ID_REQUIRED",400);
 const svc=b44.asServiceRole.entities;
 const source=await svc.NexWhatsAppInbox.get(inboxId).catch(()=>null);
 if(!source||!source.organization_id||!validJid(source.contact_key))return error("INBOX_NOT_FOUND",404);
 if(source.status!=="pending")return ok({skipped:true,reason:"ALREADY_HANDLED"});
 if(Date.now()-Date.parse(String(source.received_at||""))>3*60*1000){
  // Never destroy an old unanswered customer message on a manual drain.
  // An operator must investigate the original record before any reprocessing.
  return ok({skipped:true,reason:"STALE_EVENT_RECONCILIATION_REQUIRED"});
 }
 const org=source.organization_id,contact=source.contact_key;
 const conn=await unique(svc.NexWhatsAppConnection,{organization_id:org,active:true});
 if(!conn||conn.status!=="connected"||!["test","live"].includes(conn.automation_mode)){
  return ok({skipped:true,reason:"AUTOMATION_PAUSED"});
 }
 const cfg=serverConfig(k=>Deno.env.get(k)||"");
 if(!cfg.encryptionKey||cfg.encryptionKey.length<32||!cfg.serverConfigured)return error("INBOX_UNAVAILABLE",503);
 const output=await processWhatsAppInbox(svc,b44,org,contact,conn,cfg,source);
 if(output.status==="overflow")return error("INBOX_OVERFLOW",503);
 return ok(output);
}

async function handleOrderStatusNotification(body,b44){
 // Invoked after a verified NativeOrder status change. Tenant staff may notify
 // only for the transition they have permission to perform; entity and org
 // are still re-read under service role before any WhatsApp send.
 const org=cleaned(body.organization_id,120);
 const id=cleaned(body.order_id,120);
 const expected=cleaned(body.expected_status,45);
 if(!/^[A-Za-z0-9_-]{2,120}$/.test(org)||!id||
  !["preparing","ready","out_for_delivery","completed","cancelled"].includes(expected))
  return error("INVALID_STATUS_EVENT");
 const user=await b44.auth.me().catch(()=>null);
 if(!await canNotifyOrderStatus(b44,user,org,expected))return error("FORBIDDEN",403);
 const svc=b44.asServiceRole.entities;
 const orderRows=items(await svc.NativeOrder.filter({id,organization_id:org},{limit:2}));
 if(orderRows.length!==1)return ok({skipped:true,reason:"ORDER_NOT_FOUND"});
 const order=orderRows[0];
 if(!statusNotificationEligible(order,expected))return ok({skipped:true,reason:"NOT_ACTIONABLE"});
 const [conn,store]=await Promise.all([
  unique(svc.NexWhatsAppConnection,{organization_id:org,active:true}),
  unique(svc.StoreProfile,{organization_id:org})
 ]);
 if(!store||!conn||conn.status!=="connected"||!["live","test"].includes(conn.automation_mode))
  return ok({skipped:true,reason:"AUTOMATION_OFF"});
 const phone=canonicalBrazilianPhone(order.customer_phone);
 if(!phone)return ok({skipped:true,reason:"PHONE_INVALID"});
 if(conn.automation_mode==="test"&&!matchesTestPhone(phone,conn.test_phone))
  return ok({skipped:true,reason:"OUTSIDE_TEST_PHONE"});
 const cfg=serverConfig(k=>Deno.env.get(k)||"");
 if(!cfg.serverConfigured||!cfg.encryptionKey||cfg.encryptionKey.length<32)
  return error("STATUS_NOTIFICATION_UNAVAILABLE",503);
 // Decrypt and validate BEFORE claiming. Failed credentials must not mark a notice as delivered.
 const token=await decryptToken(conn,cfg.encryptionKey);
 const message=orderStatusNotice(order,store);
 if(!message)return ok({skipped:true,reason:"NO_NOTICE"});
 const claimed=await claimOrderStatusNotification(svc.NativeOrder,order,expected);
 if(!claimed)return ok({skipped:true,reason:"ALREADY_CLAIMED"});
 try{
  await providerJson(fetch,cfg.baseUrl,"/send/text",{
   method:"POST",token,
   body:{number:phone,text:message,linkPreview:false,delay:400}
  });
  const sentAt=new Date().toISOString();
  await svc.NativeOrder.updateMany({
   id,organization_id:org,status:expected,status_notification_claim:expected
  },{$set:{status_last_notified:expected,status_notified_at:sentAt}}).catch(()=>undefined);
  await svc.NexWhatsAppConnection.updateMany({id:conn.id,organization_id:org,active:true},
   {$set:{last_outbound_at:sentAt}}).catch(()=>undefined);
  return ok({sent:true});
 }catch(failure){
  await svc.NativeOrder.updateMany({
   id,organization_id:org,status:expected,status_notification_claim:expected
  },{$set:{status_notification_claim:"failed:"+expected}}).catch(()=>undefined);
  console.warn("nex_order_status_notice_failed",cleaned(failure?.code||"SEND_FAILED",50));
  return error("STATUS_NOTIFICATION_SEND_FAILED",502);
 }
}

async function handleFollowUp(body,b44){
 // Workflow calls this function as an app admin. Do not expose service-role
 // customer search or messaging to an anonymous HTTP caller.
 const user=await b44.auth.me().catch(()=>null);
 if(!user)return error("LOGIN_REQUIRED",401);
 if(user.role!=="admin")return error("FORBIDDEN",403);
 const org=cleaned(body.organization_id,120);
 const sessionId=cleaned(body.session_id,120);
 const expected=cleaned(body.last_incoming_id,200);
 if(!/^[A-Za-z0-9_-]{2,120}$/.test(org)||!sessionId||!expected)return error("INVALID_FOLLOWUP",400);
 const svc=b44.asServiceRole.entities;
 const session=await svc.NexCommerceSession.get(sessionId).catch(()=>null);
 if(!session||session.organization_id!==org)return error("NOT_FOUND",404);
 const [conn,profile,store]=await Promise.all([
  unique(svc.NexWhatsAppConnection,{organization_id:org,active:true}),
  unique(svc.NexProfile,{organization_id:org}),
  unique(svc.StoreProfile,{organization_id:org})
 ]);
 const verdict=followupEligibility({session,connection:conn,profile,store,expectedIncomingId:expected});
 if(!verdict.eligible)return ok({skipped:true,reason:verdict.reason});
 if(conn.automation_mode==="test"&&!matchesTestPhone(session.contact_key,conn.test_phone))
  return ok({skipped:true,reason:"OUTSIDE_TEST_PHONE"});
 const phone=canonicalBrazilianPhone(session.contact_phone||session.contact_key);
 if(!phone)return ok({skipped:true,reason:"PHONE_UNAVAILABLE"});
 // The public checkout stores the phone under NativeOrder, in this tenant.
 // Missing, malformed or truncated lookup results must NOT trigger outreach.
 const firstLookup=await lookupCustomerOrders(svc.NativeOrder,{organizationId:org,phone});
 if(!firstLookup.verified)return ok({skipped:true,reason:firstLookup.reason});
 const followupAnchor=session.stage==="product"?session.draft?.menu_link_intent_at:session.last_message_at;
 if(customerOrdersSince(firstLookup.orders,phone,followupAnchor).length)
  return ok({skipped:true,reason:"ORDER_ALREADY_PLACED"});
 const cfg=serverConfig(k=>Deno.env.get(k)||"");
 if(!cfg.encryptionKey||!cfg.serverConfigured)return error("FOLLOWUP_UNAVAILABLE",503);
 // Claim a single reminder per session before sending. An external retry
 // must not send more than one message; failure remains visible in logs.
 const claimed=await svc.NexCommerceSession.updateMany({
  id:session.id,organization_id:org,channel:"whatsapp",status:"open",
  updated_date:session.updated_date,last_incoming_id:expected
 },{$set:{draft:{...session.draft,followup_sent_for:expected}}});
 if(claimed?.updated!==1)return ok({skipped:true,reason:"SESSION_CHANGED"});
 const latest=await svc.NexCommerceSession.get(session.id);
 if(latest.last_incoming_id!==expected||latest.status!=="open"||latest.stage!==session.stage)
  return ok({skipped:true,reason:"CUSTOMER_REPLIED"});
 // Recheck after taking the session claim: the customer might have checked
 // out via the public menu while the timer was waking up.
 const secondLookup=await lookupCustomerOrders(svc.NativeOrder,{organizationId:org,phone});
 if(!secondLookup.verified)return ok({skipped:true,reason:secondLookup.reason});
 if(customerOrdersSince(secondLookup.orders,phone,followupAnchor).length)
  return ok({skipped:true,reason:"ORDER_ALREADY_PLACED"});
 const text=politeFollowUp({store,session});
 try{
  const token=await decryptToken(conn,cfg.encryptionKey);
  await providerJson(fetch,cfg.baseUrl,"/send/text",{
   method:"POST",token,body:{number:session.contact_key,text,linkPreview:false,delay:400}
  });
  const sentAt=new Date().toISOString();
  await svc.NexCommerceSession.updateMany({
   id:session.id,organization_id:org,channel:"whatsapp",last_incoming_id:expected
  },{$set:{last_reply:text,last_sent_at:sentAt}}).catch(()=>undefined);
  await svc.NexWhatsAppConnection.updateMany({id:conn.id,organization_id:org,active:true},
   {$set:{last_outbound_at:sentAt}}).catch(()=>undefined);
  return ok({sent:true});
 }catch(e){
  console.warn("nex_followup_send_failed",cleaned(e?.code||"PROVIDER_SEND_FAILED",55));
  return error("FOLLOWUP_SEND_FAILED",502);
 }
}

export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return error("METHOD_NOT_ALLOWED",405);
 const length=Number(req.headers.get("content-length")||0);
 if(Number.isFinite(length)&&length>18000)return error("PAYLOAD_TOO_LARGE",413);
 let body;
 try{
  const raw=await req.text();
  if(!raw||raw.length>18000)return error("PAYLOAD_TOO_LARGE",413);
  body=JSON.parse(raw);
 }catch{return error("INVALID_BODY",400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return error("INVALID_BODY",400);
 try{
  const b44=createClientFromRequest(req);
  if(body.EventType)return await handleWebhook(req,body,b44);
  if(body.action==="process_inbox")return await handleInboxDrain(body,b44);
  if(body.action==="process_inbox_async")return await handleAsyncInboxDrain(body,b44);
  if(body.action==="inbox_async_health")return await handleAsyncPendingHealth(body,b44);
  if(body.action==="inbox_async_manual_recovery")return await handleManualAsyncRecovery(body,b44);
  if(body.action==="inbox_health")return await handleInboxHealth(body,b44);
  if(body.action==="inbox_incidents")return await handleInboxIncidentList(body,b44);
  if(body.action==="inbox_incident_close")return await handleInboxIncidentClose(body,b44);
  if(body.action==="inbox_pending_list")return await handleInboxPendingList(body,b44);
  if(body.action==="inbox_pending_close")return await handleInboxPendingClose(body,b44);
  if(body.action==="order_status_notification")return await handleOrderStatusNotification(body,b44);
  if(body.action==="follow_up")return await handleFollowUp(body,b44);
  return await handlePreview(req,body,b44);
 }catch(failure){
  const code=cleaned(failure?.message||"",90);
  // Never log payloads, phone numbers or provider tokens.
  console.warn("nex_commerce_handler_failed",["DUPLICATE_TENANT_RECORD","SESSION_VERSION_CONFLICT","STORE_NOT_CONFIGURED"].includes(code)?code:"INTERNAL_ERROR");
  return error(code==="SESSION_VERSION_CONFLICT"?"CONCURRENT_MESSAGE":code==="STORE_NOT_CONFIGURED"?"STORE_NOT_CONFIGURED":"SERVICE_UNAVAILABLE",code==="SESSION_VERSION_CONFLICT"?409:503);
 }
}

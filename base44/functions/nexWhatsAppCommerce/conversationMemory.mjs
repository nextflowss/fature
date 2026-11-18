// Tenant/contact-scoped durable transcript and safe, explicitly confirmed preferences.
// This is MEMORY (retrieval), not online model training and never edits store rules.
const rows=result=>Array.isArray(result)?result:Array.isArray(result?.items)?result.items:[];
const short=(value,max=1200)=>String(value??"").trim().slice(0,max);
const norm=value=>short(value,300).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
const now=()=>new Date().toISOString();
const scope=({organizationId,channel,contactKey})=>({
 organization_id:short(organizationId,120),channel:channel==="preview"?"preview":"whatsapp",contact_key:short(contactKey,170)
});
const sensitive=text=>short(text).replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,"[CPF]")
 .replace(/\b(?:\d[ -]?){13,19}\b/g,"[DADOS]").replace(/\b(?:senha|password|token|chave privada)\s*[:=]\s*\S+/gi,"[DADO PROTEGIDO]");
const exactIntent=t=>norm(t).replace(/[.!?]+$/,"");
export function explicitCustomerPreference(message){
 const t=exactIntent(message);
 if(/^(?:nunca|nao quero que (?:voce|me)|pare de|por favor nao)\s+(?:me\s+)?(?:oferecer|ofereca|oferece|sugerir|sugira)\s+(?:mais\s+)?(?:adicionais|extras|sobremesas|produtos)\b/.test(t)||
   /\bnao me (?:ofereca|oferece|sugira) (?:mais )?(?:adicionais|extras|sobremesas)\b/.test(t))
  return {kind:"avoid_upsell",value:"true"};
 if(/\b(?:sempre|geralmente|costumo|prefiro)\b/.test(t)&&/\bsucos?\b/.test(t)){
  if(/\bsem leite\b/.test(t)&&!/\bcom leite\b/.test(t))return {kind:"juice_preparation",value:"sem_leite"};
  if(/\bcom leite\b/.test(t)&&!/\bsem leite\b/.test(t))return {kind:"juice_preparation",value:"com_leite"};
 }
 if(/\b(?:sempre|geralmente|costumo|prefiro)\b/.test(t)){
  if(/\bretirada\b/.test(t)&&!/\bentrega\b/.test(t))return {kind:"preferred_fulfillment",value:"pickup"};
  if(/\bentrega\b/.test(t)&&!/\bretirada\b/.test(t))return {kind:"preferred_fulfillment",value:"delivery"};
 }
 return null;
}
export function observableFeedback(message,reply="",previousReply=""){
 const t=norm(message);
 const answer=norm(reply),prior=norm(previousReply);
 if(/\b(?:esqueceu|faltou|nao colocou|nao incluiu|cad[eê])\b.*\b(?:item|pedido|coxinha|suco|refri|bebida|salgado|doce)\b/.test(t))return "missing_item";
 if(/\b(?:ja falei|ja respondi|ja disse|perguntou de novo|voce ja perguntou|nao pergunte de novo)\b/.test(t))return "repeated_question";
 if(/\b(?:quero mudar|mudar|trocar|troca)\b.*\b(?:retirada|entrega)\b/.test(t)&&/primeiro precisamos completar|nao posso mudar/.test(answer))return "channel_change_failed";
 if(/\b(?:ja falei|ja disse)\b.*\btroco\b/.test(t)||/\bpra \d+\b/.test(t)&&/\bqual o valor\b/.test(answer))return "cash_change_failed";
 if(/(?:me manda|me envia|quero|ver|mostra).*(?:link|cardapio|cat[aá]logo)/.test(t)&&
   !/https?:\/\//.test(reply))return "catalog_link_missed";
 if(answer&&answer===prior&&/me conta o que voce procura|como posso te ajudar|me diz o que voce quer/.test(answer))
  return "generic_loop";
 return null;
}
function sanitizedHistory(messages){
 return messages.slice().reverse().filter(m=>["customer","assistant"].includes(m.role))
  .map(m=>({role:m.role==="customer"?"user":"assistant",text:sensitive(m.text).slice(0,500)}));
}
export function formatLearningMemory(entries=[]){
 const allowed=new Set(["avoid_upsell","juice_preparation","preferred_fulfillment"]);
 const prefs={};
 for(const e of entries){
  if(e?.active===false||e?.source!=="explicit_customer"||!allowed.has(e.kind))continue;
  const value=short(e.value,35);
  if(e.kind==="avoid_upsell"&&value==="true")prefs.avoidUpsell=true;
  if(e.kind==="juice_preparation"&&["sem_leite","com_leite"].includes(value))prefs.juicePreparation=value;
  if(e.kind==="preferred_fulfillment"&&["delivery","pickup"].includes(value))
   prefs.preferredFulfillment=value; // reminder only; must STILL ask on every new order
 }
 return prefs;
}
function relevantMessages(messages,question,limit=4){
 const tokens=new Set(norm(question).split(/[^a-z0-9]+/).filter(x=>x.length>=5&&!["quero","sobre","poder","fazer","pedido","agora","qualquer","minha","minhas"].includes(x)));
 if(!tokens.size)return [];
 const rank=(row)=>{
  const words=new Set(norm(row.text).split(/[^a-z0-9]+/));
  return [...tokens].filter(t=>words.has(t)).length;
 };
 return messages.filter(m=>m.role==="customer").map(m=>({m,score:rank(m)}))
  .filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,limit).map(x=>({
   role:"user",text:sensitive(x.m.text).slice(0,260)
  }));
}
export async function loadConversationMemory(svc,{organizationId,channel,contactKey,message=""}){
 const q=scope({organizationId,channel,contactKey});
 if(!q.organization_id||!q.contact_key)return {recent:[],relevant:[],preferences:{},conversationId:""};
 try{
  const conversations=rows(await svc.NexConversation.filter(q,{sort:"-last_message_at",limit:12}));
  const [transcripts,learning]=await Promise.all([
   Promise.all(conversations.filter(x=>x?.id).slice(0,8).map(row=>
    svc.NexConversationMessage.filter({
     organization_id:q.organization_id,conversation_id:row.id
    },{sort:"-created_date",limit:100}))),
   svc.NexCommerceLearning.filter(q,{sort:"-last_observed_at",limit:20})
  ]);
  // Different sessions of the SAME tenant/contact are one customer history.
  // The full records remain durable, while the active AI window is bounded.
  const all=transcripts.flatMap(rows).sort((a,b)=>
   Date.parse(b.created_date||0)-Date.parse(a.created_date||0)).slice(0,400);
  const recent=sanitizedHistory(all.slice(0,34));
  const relevant=relevantMessages(all.slice(34),message,4);
  return {conversationId:conversations.find(x=>x.status==="open")?.id||conversations[0]?.id||"",
   recent,relevant,preferences:formatLearningMemory(rows(learning)),countLoaded:all.length};
 }catch{return {recent:[],relevant:[],preferences:{},conversationId:"",unavailable:true};}
}
async function findConversation(svc,q){
 const active={...q,status:"open"};
 const existing=rows(await svc.NexConversation.filter(active,{limit:3}));
 if(existing.length>1)throw Error("AMBIGUOUS_OPEN_CONVERSATION");
 if(existing.length===1)return existing[0];
 // A closed historical conversation is never overwritten. Keep it available
 // for retrieval, and create a separate open transcript for this new session.
 const reread=rows(await svc.NexConversation.filter(active,{limit:3}));
 if(reread.length>1)throw Error("AMBIGUOUS_OPEN_CONVERSATION");
 return reread[0]||await svc.NexConversation.create({...q,status:"open",last_message_at:now()});
}
async function insertMessage(svc,q,conversationId,role,text,id){
 const requestId=short(id,200);
 const query={organization_id:q.organization_id,conversation_id:conversationId,role,request_id:requestId};
 const seen=rows(await svc.NexConversationMessage.filter(query,{limit:2}));
 if(seen.length)return false;
 await svc.NexConversationMessage.create({...query,text:sensitive(text)});
 return true;
}
async function storeSignal(svc,q,conversationId,messageId,input,answer,priorReply="",stageBefore="",stageAfter=""){
 const learning=explicitCustomerPreference(input);
 if(learning){
  const query={...q,kind:learning.kind};
  const seen=rows(await svc.NexCommerceLearning.filter(query,{limit:3}));
  if(seen.length>1)throw Error("AMBIGUOUS_LEARNING");
  const patch={value:learning.value,source:"explicit_customer",evidence_message_id:short(messageId,200),last_observed_at:now(),active:true};
  if(seen.length===1)await svc.NexCommerceLearning.updateMany(
   {...query,id:seen[0].id,updated_date:seen[0].updated_date},{$set:patch});
  else await svc.NexCommerceLearning.create({...query,...patch});
 }
 const category=observableFeedback(input,answer,priorReply);
 if(!category)return;
 const messageKey=short(messageId,200);
 const query={...q,message_id:messageKey,category};
 const existing=rows(await svc.NexAgentFeedback.filter(query,{limit:2}));
 if(existing.length)return;
 await svc.NexAgentFeedback.create({...query,conversation_id:conversationId,
  stage_before:short(stageBefore,60),stage_after:short(stageAfter,60),status:"observed"});
}
export async function recordDeliveredConversation(svc,{organizationId,channel,contactKey,inbound=[],reply="",outboundId="",previousReply="",stageBefore="",stageAfter=""}){
 const q=scope({organizationId,channel,contactKey});
 if(!q.organization_id||!q.contact_key||!outboundId||!reply)return {recorded:false};
 const conversation=await findConversation(svc,q);
 const entries=(Array.isArray(inbound)?inbound:[]).slice(0,15)
  .filter(x=>x?.text&&x?.id).map(x=>({id:short(x.id,200),text:short(x.text,1200)}));
 for(const row of entries)await insertMessage(svc,q,conversation.id,"customer",row.text,row.id);
 await insertMessage(svc,q,conversation.id,"assistant",reply,"reply:"+short(outboundId,185));
 // Corrections and preferences are bounded, explicit and tenant-local; no
 // prompt rewrites, no external sends and no changes to checkout data.
 for(const [index,entry] of entries.entries()){
  try{
   await storeSignal(svc,q,conversation.id,entry.id,entry.text,
    index===entries.length-1?reply:"",index===entries.length-1?previousReply:"",
    stageBefore,stageAfter);
  }catch{ /* A feedback failure never retries an acknowledged WhatsApp send. */ }
 }
 await svc.NexConversation.updateMany({id:conversation.id,...q},
  {$set:{last_message_at:now(),status:"open"}}).catch(()=>undefined);
 return {recorded:true,conversationId:conversation.id};
}

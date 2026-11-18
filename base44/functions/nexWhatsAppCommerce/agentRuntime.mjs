// The LLM selects an action; only this server-side adapter may change a cart.
// A language-model utterance is never trusted as a price, order ID or payment.
import {nextCommerceTurn,freshDraft,publicCatalog,activeGroups,activeOptions,quoteDraft,normalizeText,isVerifiedPendingSelection} from "./commerceModel.mjs";
import {findDetailedRequestedProducts} from "./conversationIntent.mjs";
import {storeMenuUrl} from "./salesStrategy.mjs";
import {resemblesRegisteredDeliveryZone} from "./deliveryZoneNames.mjs";
import {colaVariant} from "./beverageCatalogAlias.mjs";
import {checkoutApproval,nextMissingDetail,streetNumberFromText,explicitFulfillmentChoice} from "./checkoutConversationPolicy.mjs";
import {checkUserCheckoutTurn,reconcileCompletedStep} from "./checkoutAgentBridge.mjs";
export const AGENT_ACTIONS=[
 "greet","add_items","choose_option","finish","decline","pickup","delivery",
 "address","payment","confirm","cancel","new_order","order_status","question","chat"
];
export const ACTION_TOOL={
 type:"function",name:"operate_next_delivery",
 description:"Selecione a ação correta para esta mensagem e execute-a usando somente o cardápio, as regras e o estado atual da loja. Use question/chat para conversar sem alterar o pedido. Esta ferramenta valida carrinho, complementos, preços e pagamentos antes de qualquer execução.",
 strict:true,
 parameters:{
  type:"object",additionalProperties:false,required:["intent","normalized_utterance"],
  properties:{
   intent:{type:"string",enum:AGENT_ACTIONS},
   normalized_utterance:{type:"string",description:"Uma reformulação curta do pedido em português do cliente, apenas quando ajudar a identificar itens. Nunca adicione produto ou quantidade não solicitado. Senão, repita a fala original."}
  }
 }
};
const MAX_STEPS=4;
const trim=(v,len=400)=>String(v||"").trim().slice(0,len);
const noMutation=(state,reply)=>({
 reply,stage:state.stage,draft:state.draft,shouldCreate:false
});
const current=(stage,draft)=>({stage:stage||"start",draft:{...freshDraft(),...(draft||{})}});
const explicitlyConfirmed=checkoutApproval;
export function parseAgentAction(payload){
 if(!payload||payload.type!=="function_call"||payload.name!=="operate_next_delivery"||
  typeof payload.call_id!=="string"||payload.call_id.length>130)throw Error("AGENT_TOOL_MISSING");
 let args;
 try{args=JSON.parse(String(payload.arguments||""));}catch{throw Error("AGENT_TOOL_ARGUMENTS_INVALID");}
 if(!args||!AGENT_ACTIONS.includes(args.intent)||typeof args.normalized_utterance!=="string")throw Error("AGENT_TOOL_ARGUMENTS_INVALID");
 return {intent:args.intent,normalized_utterance:trim(args.normalized_utterance,300)};
}
export function verifiedCartState(ctx,draft){
 try{
  const quote=quoteDraft(draft,ctx);
  return {items:quote.items.map(item=>({
   name:trim(item.name,85),quantity:item.quantity,unit_price:item.unit_price,
   total:item.total,
   options:(item.selected_complements||[]).flatMap(group=>(group.options||[]).map(o=>trim(o.name,70)))
  })),subtotal:quote.subtotal,delivery_fee:quote.fee,total:quote.total};
 }catch{return {items:[],subtotal:null,delivery_fee:null,total:null,invalid:true};}
}
export function pendingOptions(ctx,draft){
 const product=(ctx.products||[]).find(p=>String(p.id)===String(draft.pending?.product_id));
 if(!product)return null;
 const selected=new Set((draft.pending.selections||[]).map(x=>String(x.group_id)));
 return {name:product.name,quantity:draft.pending.quantity,
  groups:activeGroups(ctx.groups||[],product.id).map(g=>({
    id:String(g.id),name:trim(g.name,85),answered:selected.has(String(g.id)),
    min:Number(g.min_select??0),max:Number(g.max_select??1),
    options:activeOptions(g).map(o=>({id:String(o.id),name:trim(o.name,80),extra:Number(o.price||0)}))
   })).slice(0,8)
 };
}
export function agentStateSummary(ctx,stage,draft,extra={}){
 return {stage,
  cart:verifiedCartState(ctx,draft),
  pending:pendingOptions(ctx,draft),
  queued_count:(draft.queued_products||[]).length,
  fulfillment:draft.channel||"",
  district:draft.district||"",
  street:trim(draft.street,120),
  house_number:trim(draft.number,30),
  zone_selected:Boolean(draft.zone_id),
  name:trim(draft.name,80),
  payment:draft.payment||"",
  missing_detail:nextMissingDetail(draft,ctx),
  upsell_already_offered:Boolean(draft.upsell_shown),
  checkout_started:Boolean(draft.checkout_started),
  last_question:trim(extra.lastQuestion,240),
  ...(extra.after?{last_action:extra.after}:{})
 };
}
function safeNormalizedOrder(original,rewritten,ctx){
 const catalog=publicCatalog(ctx.products||[],ctx.categories||[]);
 const foundOriginal=findDetailedRequestedProducts(original,catalog,ctx.groups||[]);
 if(!rewritten||rewritten.length>280)return original;
 const normalized=findDetailedRequestedProducts(rewritten,catalog,ctx.groups||[]);
 if(!normalized.length)return original;
 if(foundOriginal.length){
  // The model is not allowed to add, delete or reorder explicitly recognized items.
  if(normalized.length!==foundOriginal.length||
   normalized.some((x,i)=>String(x.product_id)!==String(foundOriginal[i].product_id)||x.quantity!==foundOriginal[i].quantity))return original;
  // Colloquial "coca" can be rewritten by the model without its variant.
  // Always keep the customer's original exact beverage preference.
  if(foundOriginal.some(x=>/\bcoca\b|\bguarana\b/.test(normalizeText(x.detail))))return original;
 }else{
  // For ambiguous wording, let the model ground a product name to the catalog;
  // the final confirmed receipt remains the customer's approval.
  if(!/\b(quero|gostaria|pedir|compra|comprar|adicion|coloca|manda|envia|mais um|mais uma)\b/.test(normalizeText(original)))return original;
  if(normalized.length>3)return original;
 }
 return rewritten;
}
function customerClearlyOrders(message){
 const t=normalizeText(message).normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 if(/\b(nao quero|nao pedi|nao coloca|retira|remove|tira do pedido)\b/.test(t))return false;
 return /\b(quero|gostaria|pedi|pedido|faltou|esqueceu|esqueceram|acrescenta|adiciona|adicionar|incluir|inclui|coloca|colocar|manda|me ve|vou querer|mais uma|mais um)\b/.test(t);
}
function mentionedMissingFromCart(mentioned,draft){
 const already=new Set([
  ...(draft.cart||[]).map(x=>String(x.product_id)),
  ...(draft.queued_products||[]).map(x=>String(x.product_id)),
  draft.pending?.product_id?String(draft.pending.product_id):""
 ]);
 return mentioned.filter(x=>!already.has(String(x.product_id)));
}
function guardRequestedBeforeSubmit(result,ctx,mode){
 if(!result?.shouldCreate)return result;
 const expected=result.draft?.requested_product_ids||[];
 const existing=new Set((result.draft.cart||[]).map(x=>String(x.product_id)));
 const missing=expected.filter(x=>!existing.has(String(x)));
 if(!missing.length)return result;
 const missingProduct=(ctx.products||[]).find(p=>String(p.id)===String(missing[0]));
 if(!missingProduct)return {...result,stage:"cart",shouldCreate:false,request:undefined,
  reply:"Um item mencionado anteriormente não pôde ser confirmado no catálogo. Confira o pedido antes de registrar. 🙏"};
 const text=/\brefri\b.*\blata\b/i.test(missingProduct.name)?"quero uma coca lata":"quero "+missingProduct.name;
 const recovered=nextCommerceTurn({stage:"cart",draft:{...result.draft,checkout_started:true,upsell_shown:true}},text,ctx,mode);
 return {...recovered,shouldCreate:false,request:undefined};
}

export function applyAgentAction({previous={},message="",plan={},ctx={},mode="test"}){
 let state=current(previous.stage,previous.draft);
 const selectedChannel=explicitFulfillmentChoice(message);
 // The model cannot select delivery or pickup based only on a previous order
 // or saved customer address. This turn must actually say the method.
 const modelIntent=AGENT_ACTIONS.includes(plan.intent)?plan.intent:"chat";
 const declared=["delivery","pickup"].includes(modelIntent)&&modelIntent!==selectedChannel?
  (selectedChannel||"chat"):modelIntent;
 const catalog=publicCatalog(ctx.products||[],ctx.categories||[]);
 const mentioned=findDetailedRequestedProducts(message,catalog,ctx.groups||[]);
 const actualMissing=mentionedMissingFromCart(mentioned,state.draft);
 // When the customer says "faltou a coca", keep the tool-based architecture
 // but correct an incorrect LLM "chat/question" intent using catalog evidence.
 const nounOrder=["product","cart","review"].includes(state.stage)&&mentioned.length>0&&
  !/\b(nao|sem|tira|retira|remove|esquece)\b/.test(normalizeText(message))&&
  !/\?|\b(quanto|preco|valor|tem|vende|saber|disponivel|qual e)\b/.test(normalizeText(message));
 const forceAdd=(customerClearlyOrders(message)||nounOrder)&&actualMissing.length>0&&
  !["complement","complement_pair"].includes(state.stage);
 const pendingGroup=(ctx.groups||[]).find(g=>Array.isArray(g.product_ids)&&
  g.product_ids.map(String).includes(String(state.draft.pending?.product_id||""))&&colaVariant(g,message));
 const shortAnswer=!/\?|^(quanto|qual|quais|como|tem|voces tem|vende|preco|valor|saber)\b/.test(normalizeText(message));
 const choiceOverride=["complement","complement_pair"].includes(state.stage)&&
  (isVerifiedPendingSelection(state.stage,state.draft,message,ctx)||
   (shortAnswer&&(Boolean(pendingGroup)||["chat","question"].includes(declared))));
 const zoneAnswer=state.stage==="zone"&&shortAnswer&&
  resemblesRegisteredDeliveryZone(message,ctx.zones||[]);
 const districtAnswer=state.stage==="district"&&shortAnswer&&normalizeText(message).length>=3&&
  !/\d/.test(message);
 const streetAnswer=state.stage==="address"&&Boolean(streetNumberFromText(message));
 const channelAnswer=Boolean(selectedChannel)&&
  ["cart","upsell","channel","zone","district","address","name","payment","change","review"].includes(state.stage);
 const forcedIntent=forceAdd?"add_items":choiceOverride?"choose_option":zoneAnswer||districtAnswer||streetAnswer?"address":
  channelAnswer?selectedChannel:declared;
 const intent=forcedIntent;
 const grounded=checkUserCheckoutTurn({previous:state,message,plan:{intent},ctx,mode});
 if(grounded.handled)return {...guardRequestedBeforeSubmit(grounded.result,ctx,mode),intent:"verified_checkout",applied_steps:0};
 state=grounded.previous;
 if((intent==="add_items"||forceAdd)&&(customerClearlyOrders(message)||nounOrder)){
  const tracked=Array.isArray(state.draft.requested_product_ids)?state.draft.requested_product_ids:[];
  state.draft.requested_product_ids=[...new Set([...tracked,...mentioned.map(x=>String(x.product_id))])].slice(0,18);
 }
 let result=null,steps=0;
 const execute=(text)=>{
  if(steps++>=MAX_STEPS)throw Error("AGENT_ACTION_LIMIT");
  result=guardRequestedBeforeSubmit(nextCommerceTurn(state,text,ctx,mode),ctx,mode);
  if(result.shouldCreate && !explicitlyConfirmed(message)){
   // Never turn the model's intent alone into a purchase confirmation.
   result=noMutation(state,"Antes de registrar, preciso da sua confirmação do resumo do pedido.");
  }
  state={stage:result.stage,draft:result.draft};
  return result;
 };
 if(intent==="order_status")return {...noMutation(state,"Consultando o seu pedido no sistema."),lookupOrder:true,intent};
 if(intent==="question"||intent==="chat"){
  const kept=reconcileCompletedStep(noMutation(state,"Claro! 😊 Me conta o que você procura e te ajudo com as opções da loja."),ctx,mode);
  return {...kept,intent};
 }
 if(intent==="greet"){
  if(["start","done"].includes(state.stage))execute("oi");
  else result=noMutation(state,(state.draft.cart||[]).length?
    "Oi! 😊 Seu pedido continua por aqui. Quer seguir com ele ou precisa de ajuda para escolher mais alguma coisa?":
    "Oi! 😊 Que bom falar com você! Já sabe o que quer pedir ou prefere uma indicação do nosso cardápio?");
 }else if(intent==="new_order"){
  state=current("start",{...freshDraft(),followup_opt_out:Boolean(state.draft.followup_opt_out)});
  execute("oi");
 }else if(intent==="cancel"){
  execute("cancelar pedido");
 }else if(intent==="pickup"||intent==="delivery"){
  const want=intent==="pickup"?"retirada":"delivery";
  if(!state.draft.cart.length){
   state.draft.preferred_channel=want;
   result=noMutation(state,"Opção "+want+" anotada. Primeiro escolha o produto.");
  }else{
    if(state.stage==="cart"){
     state.draft.preferred_channel=want;
     execute("finalizar");
    }else if(state.stage==="upsell"){
     state.draft.preferred_channel=want;
     execute("não");
    }else if(state.stage==="channel")execute(want);
   if(!result)result=noMutation(state,"Primeiro precisamos completar a seleção atual.");
  }
 }else if(intent==="finish"){
  if(state.stage==="cart")execute("finalizar");
  else if(state.stage==="upsell")execute("não");
  else result=noMutation(state,"Para fechar, precisamos concluir o item em andamento.");
 }else if(intent==="decline"){
  if(["cart","upsell","complement","complement_pair"].includes(state.stage))execute("não");
  else result=noMutation(state,"Tudo bem, sem extras.");
 }else if(intent==="confirm"){
  if(state.stage==="review"&&explicitlyConfirmed(message))execute("CONFIRMAR");
  else result=noMutation(state,"O pedido não foi enviado. Confirme apenas depois da comanda completa.");
 }else if(intent==="add_items"){
  const text=safeNormalizedOrder(message,plan.normalized_utterance,ctx);
  if(["review","channel","payment","name","zone","district","address"].includes(state.stage)){
   state.stage="cart";state.draft.checkout_started=true;state.draft.upsell_shown=true;
  }
  if(["complement","complement_pair","upsell"].includes(state.stage))
   result=noMutation(state,"Vamos concluir esta escolha e sigo com seu pedido. 😊");
  else execute(text);
 }else if(intent==="choose_option"||intent==="address"||intent==="payment"){
  execute(message);
 }else result=noMutation(state,"Como posso ajudar com seu pedido?");
 if(!result)result=noMutation(state,"Como posso te ajudar?");
 if(result.stage==="channel"&&state.draft.preferred_channel&&
  result.shouldCreate!==true){
  const preferred=state.draft.preferred_channel;
  delete state.draft.preferred_channel;
  execute(preferred);
 }
 const reconciled=guardRequestedBeforeSubmit(reconcileCompletedStep(result,ctx,mode),ctx,mode);
 return {...reconciled,intent,applied_steps:steps};
}
export function safeAgentReply(text,result,ctx){
 const source=trim(text,1600);
 if(!source||/##|(?:\x60){3}|sou um humano|sou uma pessoa real/i.test(source))return "";
 // Prompt/tool routing notes must never be transmitted as chat content.
 if(/o atendimento est[aá] em andamento|continue de onde o cliente parou|pergunta livre; responda|dados autorizados da loja|chame (?:a )?ferramenta|operate_next_delivery|noMutation|current_state|verified_engine_reply/i.test(source))return "";
 const d=result.draft||{};
 const isCatalogGreeting=String(result.reply||"").includes("https://next-delivery.base44.app/");
 const maxLength=isCatalogGreeting?850:320;
 if(source.length>maxLength||(source.match(/\?/g)||[]).length>1)return "";
 // The customer pays the store. Never collect a customer's Pix key, bank
 // details or demand repeated payment/name confirmation.
 if(/\b(chave\s*(?:do|de|para|do seu|da sua)?\s*pix|seu pix|sua chave pix|cpf|senha|numero do cartao|n[uú]mero do cart[aã]o)\b/i.test(source))return "";
 if(d.name&&result.stage!=="name"&&/confirme? (?:seu|o seu) nome|nome completo|qual (?:o |é o )?seu nome/i.test(source))return "";
 if(d.channel&&result.stage!=="channel"&&/(?:prefere|quer).*(?:entrega.*retirada|retirada.*entrega)/i.test(source))return "";
 if(d.payment&&result.stage!=="payment"&&/(?:forma de pagamento.*\?|(?:vai|quer) pagar.*\?|pagamento (?:ser[aá]|é).*pix.*\?)/i.test(source))return "";
 // Never allow a natural model rewrite to advertise a known paused, disabled,
 // category-hidden or out-of-stock product from an older conversation.
 // Official checkout messages are built elsewhere from the validated cart.
 const catalog=publicCatalog(ctx.products||[],ctx.categories||[]);
 const productKey=value=>normalizeText(value).replace(/[^a-z0-9]+/g," ").trim();
 const activeNames=new Set(catalog.map(p=>productKey(p.name)).filter(Boolean));
 const normalizedSource=" "+productKey(source)+" ";
 if((ctx.products||[]).some(product=>{
  const name=productKey(product.name);
  return name.length>=3&&!activeNames.has(name)&&normalizedSource.includes(" "+name+" ");
 }))return "";
 const menu=storeMenuUrl(ctx.store||{});
 const urls=(source.match(/https?:\/\/[^\s]+/gi)||[]).map(u=>u.replace(/[),.!?]+$/,""));
 if(urls.some(url=>url!==menu))return "";
 // A follow-up is allowed only if the menu link was really sent.
 if(String(result.reply||"").includes("https://next-delivery.base44.app/")&&!source.includes(menu))return "";
 // Claims that an item was included must match the official cart.
 if(/\b(inclu[ií]|adicionei|coloquei|j[aá] (?:anotei|inclu[ií]))\b/i.test(source)){
  const claims=findDetailedRequestedProducts(source,
   publicCatalog(ctx.products||[],ctx.categories||[]),ctx.groups||[]);
  const actual=new Set((d.cart||[]).map(x=>String(x.product_id)));
  if(claims.some(x=>!actual.has(String(x.product_id))))return "";
 }
 // Prevent made-up monetary values in a freeform model reply; all totals/prices
 // must come from actual product or checkout data.
 const money=source.match(/R\$\s*\d+(?:[.,]\d{2})?/g)||[];
 const approved=[];
 for(const product of publicCatalog(ctx.products||[],ctx.categories||[]))approved.push(Number(product.price||0));
 for(const group of ctx.groups||[])for(const opt of group.options||[])if(opt.active!==false)approved.push(Number(opt.price||0));
 for(const zone of ctx.zones||[])approved.push(Number(zone.fee||0));
 const cart=verifiedCartState(ctx,result.draft||{});
 for(const n of [cart.subtotal,cart.delivery_fee,cart.total])if(Number.isFinite(n))approved.push(n);
 const parsed=money.map(v=>Number(v.replace(/R\$/i,"").replace(/\s/g,"").replace(/\./g,"").replace(",",".")));
 if(parsed.some(n=>!approved.some(p=>Number.isFinite(p)&&Math.abs(p-n)<0.005)))return "";
 // A verified quote/receipt must be transmitted verbatim; the model cannot
 // replace item descriptions, totals, status or the CONFIRMAR checkpoint.
 if(["review","done","submitting"].includes(result.stage))return "";
 if(result.lookupOrder)return "";
 const stage=result.stage;
 const required={
  channel:/entrega|delivery/i,
  zone:/bairro/i,
  district:/bairro/i,
  address:/rua|endere[cç]o/i,
  name:/nome/i,
  payment:/pagamento|pix|dinheiro|cart[aã]o/i,
  change:/troco/i,
  complement_pair:/leite|sabor/i,
  complement:/sabor|op[cç][aã]o|recheio|tamanho|preparo|escolha|coca|zero|normal/i
 };
 if(required[stage]&&!required[stage].test(source))return "";
 return source;
}

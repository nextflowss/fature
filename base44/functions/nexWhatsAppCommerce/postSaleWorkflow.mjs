// Verified post-sale operations. The language model never mutates an order.
// All reads and compare-and-set writes are constrained to tenant + verified phone.
import {checkoutApproval} from "./checkoutConversationPolicy.mjs";
import {extractCheckoutBundle,extractAddressFragments} from "./checkoutFacts.mjs";
import {matchRegisteredDeliveryZone} from "./deliveryZoneNames.mjs";
import {customerOrdersToday,matchesOrderPhone} from "./orderLookup.mjs";
import {effectiveChannels} from "./availabilityRules.mjs";
import {explainPostSale} from "./postSaleSupport.mjs";
const normalize=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const money=n=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n);
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const active=o=>!["completed","cancelled"].includes(o.status);
const dateTime=v=>Date.parse(String(v||""))||0;
const clean=(v,max=160)=>String(v||"").trim().slice(0,max);
export const POST_SALE_TTL_MS=15*60*1000;
export function postSaleAction(message){
 const t=normalize(message);
 const directional=t.match(/(?:mudar|trocar|alterar|passar).*?\b(?:para|pra)\s+(?:a\s+|o\s+)?(entrega|delivery|retirada|retirar)\b/);
 if(directional)return /entrega|delivery/.test(directional[1])?"switch_delivery":"switch_pickup";
 if(/^(?:cancela|cancelar|desisto)$/i.test(t))return "cancel_request";
 if(/(?:cancelar|cancela|cancele|cancelamento|desistir|desisto).*(?:pedido|compra|comanda|senha)|(?:pedido|compra|comanda|senha).*(?:cancelar|cancela|cancelamento)|^(?:quero cancelar|pode cancelar|cancela ai)$/.test(t))return "cancel_request";
 if(/(?:mudar|trocar|alterar|quero|prefiro|vai ser|pode ser|passar).*(?:retirada|retirar|buscar na loja|vou buscar|pegar na loja)|^(?:vou buscar|prefiro retirar|retirada na loja)$/.test(t))return "switch_pickup";
 if(/(?:mudar|trocar|alterar|quero|prefiro|vai ser|pode ser|passar).*(?:entrega|delivery|entregar|receber em casa)|^(?:manda entregar|entrega no endereco|quero entrega)$/.test(t))return "switch_delivery";
 if(/(?:quanto tempo|previsao|quando chega|demora|vai demorar|prazo|estimativa)/.test(t))return "eta";
 if(/(?:cade|onde esta|meu pedido|minha senha|status|acompanhar|ja saiu|ta pronto|esta pronto|ja aceitaram|pedido aceito)/.test(t))return "status";
 return "";
}
export function postSaleReference(message){
 const ticket=normalize(message).match(/(?:senha|ficha)\s*#?\s*(\d{1,6})\b/);
 const id=normalize(message).match(/(?:comanda|pedido)\s*#?\s*([a-f0-9]{6,12})\b/);
 return {ticket:ticket?Number(ticket[1]):null,id:id?String(id[1]).toUpperCase():null};
}
export function locatePostSaleOrder(orders,message,{requireActive=false}={}){
 const list=[...(orders||[])].filter(o=>o&&o.id);
 const {ticket,id}=postSaleReference(message);
 let found=list;
 if(ticket!==null)found=found.filter(o=>o.ticket_number===ticket);
 if(id)found=found.filter(o=>String(o.id).toUpperCase().endsWith(id));
 if(!ticket&&!id){
  const live=found.filter(active);
  found=live.length?live:found.slice(0,1);
 }
 if(requireActive)found=found.filter(active);
 if(found.length>1)return {error:"MULTIPLE_ORDERS"};
 if(!found.length)return {error:"ORDER_NOT_FOUND"};
 return {order:found[0]};
}
const identifier=o=>(Number.isSafeInteger(o?.ticket_number)&&o.ticket_number>0?
 "senha *"+o.ticket_number+"* (comanda #"+String(o.id||"").slice(-6).toUpperCase()+")":
 "comanda *#"+String(o?.id||"").slice(-6).toUpperCase()+"*");
const fallback=(message)=>({handled:true,result:{stage:"done",draft:{},shouldCreate:false,reply:message}});
const response=(state,reply,pending)=>({handled:true,result:{stage:pending?"post_sale_confirm":"done",
 draft:{...state,post_sale_pending:pending||null},shouldCreate:false,reply}});
function orderError(error){
 if(error==="MULTIPLE_ORDERS")return "Encontrei mais de um pedido neste número hoje. 😊 Informe a *senha* ou o número da *comanda* para eu não alterar o pedido errado.";
 return "Não encontrei um pedido correspondente neste número hoje. Se comprou por outro telefone, a loja pode ajudar.";
}
function quoteFor(order,store,zones,channel,address={}){
 if(!["delivery","pickup"].includes(channel))return {error:"MODALIDADE_INVALIDA"};
 const availability=effectiveChannels(store);
 if(!availability[channel])return {error:"O atendimento por "+(channel==="delivery"?"entrega":"retirada")+" está indisponível neste momento."};
 if(!Number.isFinite(Number(order.subtotal))||Number(order.subtotal)<0)return {error:"Não consegui conferir o subtotal. A loja precisa revisar."};
 let fee=0,zone=null;
 if(channel==="delivery"){
  if(!address.street||!address.number||!address.district)return {error:"Preciso do bairro, rua e número para confirmar a entrega."};
  if(store.delivery_fee_mode==="zone"){
   const match=(zones||[]).filter(z=>String(z.id)===String(address.zone_id)&&z.active!==false);
   if(match.length!==1)return {error:"O bairro não está disponível para entrega."};
   zone=match[0];fee=Number(zone.fee);
  }else fee=Number(store.delivery_fee_default);
  if(!Number.isFinite(fee)||fee<0)return {error:"A taxa de entrega ainda não está configurada pela loja."};
  if(store.require_delivery_minimum!==false&&Number(order.subtotal)<Number(store.min_order_value||0))
   return {error:"O pedido está abaixo do valor mínimo para entrega."};
 }
 const total=Math.round((Number(order.subtotal)+fee)*100)/100;
 return {fee,total,zone};
}
function givenAddress(message,pending,ctx){
 const current={...pending};
 const bundle=extractCheckoutBundle(message);
 const pieces=bundle.address||extractAddressFragments(message,{street:current.street})||null;
 if(pieces){
  if(pieces.street)current.street=clean(pieces.street,250);
  if(pieces.number)current.number=clean(pieces.number,50);
  if(pieces.reference)current.reference=clean(pieces.reference,240);
 }
 if(ctx.store.delivery_fee_mode==="zone"){
  const zone=matchRegisteredDeliveryZone(message,ctx.zones||[]);
  if(zone){current.zone_id=String(zone.id);current.district=zone.name;}
 }else if(!current.district){
  const val=bundle.other||(!pieces?message:"");
  const t=clean(val.replace(/^(?:bairro|no bairro|entrega (?:no|em))\s+/i,""),85);
  if(/^[\p{L}\p{N} -]{3,85}$/u.test(t)&&!/^(?:sim|nao|confirmar|pedido|entrega|retirada|rua|avenida|pix)/i.test(t))
   current.district=t;
 }
 return current;
}
function describeChange(order,kind,quote,address){
 const name=identifier(order);
 const to=kind==="pickup"?"*retirada na loja*":"*entrega*";
 return "Posso alterar a "+name+" para "+to+"?\n"+
  (kind==="pickup"?"A taxa de entrega será removida.\n":"🛵 "+address.street+", "+address.number+" — "+address.district+"\n"+
   "Taxa de entrega: "+money(quote.fee)+"\n")+
  "*Novo total: "+money(quote.total)+"*\n\nResponda *CONFIRMAR* para atualizar. 😊";
}
// A proposal is revalidated, including the current fee, before any database write.
async function confirmPostSale({svc,ctx,org,phone,pending,message}){
 if(Date.now()-dateTime(pending.proposed_at)>POST_SALE_TTL_MS)return response({},"A alteração expirou. Peça novamente para conferir os dados atuais.",null);
 if(/^(nao|n|desiste|deixa como esta|manter|cancelar alteracao)$/i.test(normalize(message)))
  return response({},"Tudo certo! Mantive seu pedido como estava. 😊",null);
 if(!checkoutApproval(message))return response({}, "Para autorizar a alteração da comanda, responda *CONFIRMAR*. Ou diga *não* para manter como está.",pending);
 const hit=rows(await svc.NativeOrder.filter({id:pending.order_id,organization_id:org},{limit:2}));
 if(hit.length!==1||!matchesOrderPhone(phone,hit[0].customer_phone))return response({},"Não consegui validar a comanda neste número. Não alterei nada.",null);
 const order=hit[0];
 if(order.updated_date!==pending.order_version||order.status!==pending.order_status||order.payment_status!=="pending")
  return response({},"A comanda mudou ou o pagamento já foi registrado. Não fiz alterações. Consulte a loja para conferir os valores.",null);
 if(order.status!=="received")return response({},"O pedido já foi aceito ou avançou de etapa. A equipe precisa autorizar a alteração.",null);
 const patch={},now=new Date().toISOString();
 if(pending.action==="cancel_request"){
  patch.status="cancelled";patch.cancelled_at=now;patch.cancellation_reason="Cancelamento solicitado e confirmado pelo cliente via WhatsApp";
  // The interactive confirmation is itself the notification. Do not send it twice.
  patch.status_last_notified="cancelled";
 }else{
  const channel=pending.action==="switch_pickup"?"pickup":"delivery";
  const quote=quoteFor(order,ctx.store,ctx.zones,channel,pending);
  if(quote.error)return response({},"Não alterei o pedido: "+quote.error,null);
  if(Math.abs(quote.total-Number(pending.total))>0.005)
   return response({},"O valor da entrega mudou. Peça a alteração novamente para conferir o novo total.",null);
  patch.fulfillment_type=channel;patch.delivery_fee=quote.fee;patch.total=quote.total;
  patch.address_street=channel==="delivery"?pending.street:"";
  patch.address_number=channel==="delivery"?pending.number:"";
  patch.address_district=channel==="delivery"?pending.district:"";
  patch.address_reference=channel==="delivery"?pending.reference||"":"";
  patch.delivery_zone_id=channel==="delivery"?pending.zone_id||"":"";
 }
 const updated=await svc.NativeOrder.updateMany({
  id:order.id,organization_id:org,customer_phone:order.customer_phone,
  status:"received",payment_status:"pending",updated_date:order.updated_date
 },{$set:patch});
 if(updated?.updated!==1)return response({},"Houve outra alteração na comanda. Nada foi modificado por mim. Peça para conferir novamente.",null);
 return response({},pending.action==="cancel_request"?
  "✅ A "+identifier(order)+" foi *cancelada* e a loja verá a atualização no sistema.":
  "✅ Atualizei a "+identifier(order)+" para *"+(patch.fulfillment_type==="pickup"?"retirada":"entrega")+"*!\n💰 Novo total: *"+money(patch.total)+"*. 😊",null);
}
export async function processPostSale({svc,ctx,org,phone,message,previous,verifiedOrders,mode="live",allowMutation=false}){
 if(!phone)return null;
 const draft=previous?.draft||{};
 const pending=draft.post_sale_pending;
 if(pending){
  if(mode!=="live")return response(draft,"🧪 Modo teste: não alterei nenhum pedido real.",null);
  if(checkoutApproval(message)&&!allowMutation)return response(draft,"Vou manter sua comanda como está. Confira primeiro o resumo da alteração enviado no WhatsApp e depois responda *CONFIRMAR*. 😊",pending);
  if(pending.action==="switch_delivery"&&!pending.total){
   const state=givenAddress(message,pending,ctx);
   if(!state.district)return response(draft,"Em qual *bairro* será a entrega? 🛵",state);
   if(!state.street||!state.number)return response(draft,state.street?
    "Anotei *"+state.street+"*. Qual é o *número da casa*?":"Qual é a *rua e o número* para a entrega? 🛵",state);
   const hit=rows(await svc.NativeOrder.filter({id:pending.order_id,organization_id:org},{limit:2}));
   if(hit.length!==1||!matchesOrderPhone(phone,hit[0].customer_phone))return response({},"Não consegui validar o pedido, e não fiz alterações.",null);
   if(hit[0].updated_date!==pending.order_version||hit[0].status!=="received"||hit[0].payment_status!=="pending")
    return response({},"O pedido já mudou. Peça para conferir novamente com a loja.",null);
   const quote=quoteFor(hit[0],ctx.store,ctx.zones,"delivery",state);
   if(quote.error)return response(draft,quote.error+" Confira o bairro e o endereço informado.",state);
   return response(draft,describeChange(hit[0],"delivery",quote,state),
    {...state,total:quote.total,fee:quote.fee,proposed_at:new Date().toISOString()});
  }
  return confirmPostSale({svc,ctx,org,phone,pending,message});
 }
 const intent=postSaleAction(message);
 if(!intent)return null;
 if(mode!=="live"&&["cancel_request","switch_pickup","switch_delivery"].includes(intent))
  return response(draft,"🧪 Simulação: em produção eu verificaria o pedido e pediria confirmação antes de alterar. Nenhuma comanda foi modificada.",null);
 if(!verifiedOrders?.verified)return response({},"Não consegui consultar seus pedidos com segurança agora. Não alterei nenhuma comanda.",null);
 const orders=customerOrdersToday(verifiedOrders.orders,phone,Date.now(),ctx.store.business_timezone||"America/Fortaleza");
 const selection=locatePostSaleOrder(orders,message);
 if(selection.error)return response({},orderError(selection.error),null);
 const order=selection.order;
 if(!matchesOrderPhone(phone,order.customer_phone))return response({},"Não consegui conferir a titularidade da comanda.",null);
 if(intent==="status"||intent==="eta")return response({},explainPostSale({kind:intent,order,verified:true,store:ctx.store}),null);
 if(intent==="cancel_request"){
  if(order.status==="cancelled")return response({},"A "+identifier(order)+" já está cancelada. ✅",null);
  if(order.status!=="received"||order.payment_status==="paid")
   return response({},"A "+identifier(order)+" já foi aceita, preparada ou tem pagamento confirmado. A equipe da loja precisa avaliar o cancelamento; não cancelei seu pedido.",null);
  return response(draft,"Deseja realmente *cancelar* a "+identifier(order)+"?\nResponda *CONFIRMAR* para cancelar ou *não* para manter o pedido.",{
   action:intent,order_id:order.id,order_status:order.status,order_version:order.updated_date,
   proposed_at:new Date().toISOString(),total:Number(order.total)
  });
 }
 if(order.status!=="received"||order.payment_status==="paid")
  return response({},"A "+identifier(order)+" já foi aceita ou tem pagamento confirmado. A equipe da loja precisa autorizar uma mudança de entrega/retirada.",null);
 const channel=intent==="switch_pickup"?"pickup":"delivery";
 if(order.fulfillment_type===channel)return response({},"A "+identifier(order)+" já está configurada para "+(channel==="pickup"?"retirada":"entrega")+". 😊",null);
 if(order.fulfillment_type==="table")return response({},"Pedidos de mesa precisam ser alterados pela equipe.",null);
 const proposal={action:intent,order_id:order.id,order_status:order.status,
  order_version:order.updated_date,proposed_at:new Date().toISOString()};
 if(channel==="pickup"){
  const quote=quoteFor(order,ctx.store,ctx.zones,"pickup");
  if(quote.error)return response({},quote.error,null);
  return response(draft,describeChange(order,"pickup",quote,{}),{...proposal,total:quote.total});
 }
 const state=givenAddress(message,{...proposal,street:"",number:"",district:"",zone_id:"",reference:""},ctx);
 const quote=state.district&&state.street&&state.number?quoteFor(order,ctx.store,ctx.zones,"delivery",state):null;
 if(quote&&!quote.error)return response(draft,describeChange(order,"delivery",quote,state),
  {...state,total:quote.total,fee:quote.fee});
 if(quote?.error&&!/bairro|rua|número/.test(quote.error))return response({},quote.error,null);
 return response(draft,!state.district?"Em qual *bairro* você quer receber? 🛵":
  !state.street||!state.number?"Qual é a *rua e o número da casa* para a entrega? 🛵":
  "Não consegui conferir a taxa desse endereço. Informe o bairro atendido pela loja.",
  {...state,total:null});
}

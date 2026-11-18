// The AI understands intentions; this layer ensures real checkout state wins.
// Never infer a payment, customer identity or order status from model output.
import {nextCommerceTurn,presentReview,paymentOptions,quoteDraft} from "./commerceModel.mjs";
import {extractCheckoutBundle,extractAddressFragments} from "./checkoutFacts.mjs";
import {effectiveChannels} from "./availabilityRules.mjs";
import {useStoredDeliveryAddress,selectSavedAddress,savedAddressQuestion,wantsSavedAddress,refusesSavedAddress} from "./customerContext.mjs";
import {
 checkoutApproval,paymentFromText,nameFromText,hasPaymentIntent,cleanSavedName,nextMissingDetail,streetNumberFromText,isPlausibleName,explicitFulfillmentChoice,cashTenderAmount
} from "./checkoutConversationPolicy.mjs";
const clean=s=>String(s||"").trim().slice(0,120);
const validMethods=(ctx,mode)=>{
 const known=paymentOptions(ctx.store||{});
 return known.length?known:mode==="test"?["PIX","Dinheiro","Cartão"]:[];
};
const result=(stage,draft,reply)=>({stage,draft,reply,shouldCreate:false});
const nameQuestion=()=> "Qual seu *nome* pra colocar na comanda? 😊";
const channelQuestion=()=> "Você prefere *entrega* 🛵 ou *retirada* na loja?";
const payQuestion=(ctx,mode)=> {
 const methods=validMethods(ctx,mode);
 return methods.length?
  "Ótimo! 😊 E como prefere pagar? *"+methods.join("*, *")+"*.":
  "As formas de pagamento ainda precisam ser cadastradas pela loja para continuar.";
};
export function repairRememberedCheckout(draft,ctx,mode){
 const d={...draft};
 const saved=cleanSavedName(d.name,validMethods(ctx,mode));
 if(saved.name&&saved.name!==d.name)d.name=saved.name;
 else if(!isPlausibleName(d.name))d.name="";
 if(!d.payment&&saved.payment)d.payment=saved.payment;
 if(d.payment==="Dinheiro"&&d.change_for>0)d.cash_change_answered=true;
 return d;
}
export function checkoutContinuation(draft,ctx,mode="test"){
 const d=repairRememberedCheckout(draft,ctx,mode);
 if(ctx.customerProfile?.name&&!d.name)d.name=ctx.customerProfile.name;
 const missing=nextMissingDetail(d,ctx,mode);
 if(missing==="item")return result("cart",d,"O que mais você gostaria de pedir? 😊");
 if(missing==="channel")return result("channel",d,channelQuestion());
 if((missing==="zone"||missing==="district")&&ctx.customerProfile?.addresses?.length&&!d.saved_address_offered){
  d.saved_address_offered=true;d.awaiting_saved_address=true;
  return result(missing,d,savedAddressQuestion(ctx.customerProfile));
 }
 if(missing==="zone"||missing==="district")return result(missing,d,"Em qual *bairro* será a entrega? 🛵");
 if(missing==="address"){
  if(d.street&&!d.number)return result("address",d,"Anotei *"+d.street+"*. Qual o *número da casa*? Se houver quadra, pode informar também. 🛵");
  if(d.number&&!d.street)return result("address",d,"Anotei o número *"+d.number+"*. Qual é a *rua*? 🛵");
  return result("address",d,"Qual é a *rua e o número da casa* para a entrega? Pode enviar separados. 🛵");
 }
 if(missing==="name")return result("name",d,nameQuestion());
 if(missing==="payment")return result("payment",d,payQuestion(ctx,mode));
 if(missing==="change")return result("change",d,"Vai precisar de troco? 💵 Se sim, para quanto?");
 // An earlier cash tender must still cover the recomputed total after
 // delivery/pickup changes. Do not approve an outdated amount.
 if(d.payment==="Dinheiro"&&Number(d.change_for)>0){
  try{
   const priced=quoteDraft(d,ctx);
   if(priced.total!==null&&Number(d.change_for)<priced.total){
    d.change_for=0;d.cash_change_answered=false;
    const total=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(priced.total);
    return result("change",d,"O total atualizado ficou em *"+total+"*. Para qual valor precisa de troco?");
   }
  }catch{return result("cart",d,"O valor do pedido mudou. Vou precisar revisar os itens antes da confirmação.");}
 }
 try{if(!d.request_id)d.request_id=crypto.randomUUID();return result("review",d,presentReview(d,ctx));}
 catch{return result("cart",d,"Preciso conferir uma opção do pedido que mudou no cardápio. Pode me dizer qual item quer revisar?");}
}
export function checkUserCheckoutTurn({previous,message,plan,ctx,mode="test"}){
 const original=clean(message);
 const stage=previous.stage||"start";
 const d=repairRememberedCheckout(previous.draft||{},ctx,mode);
 const methods=validMethods(ctx,mode);
 // A previously saved address NEVER establishes delivery as the current
 // fulfillment method. Only the customer's own explicit utterance can select
 // or change that method, even during review.
 const requestedChannel=explicitFulfillmentChoice(original);
 if(requestedChannel&&Array.isArray(d.cart)&&d.cart.length&&
  ["cart","upsell","channel","zone","district","address","name","payment","change","review"].includes(stage)){
  const open=effectiveChannels(ctx.store||{});
  if(!open[requestedChannel])return {handled:true,result:result(stage,d,
   requestedChannel==="pickup"?"A retirada não está disponível neste momento.":"A entrega não está disponível neste momento.")};
  const changed=d.channel!==requestedChannel;
  d.channel=requestedChannel;
  d.checkout_started=true;
  d.preferred_channel="";
  if(changed){
   // Force a fresh review/request key after a material checkout change.
   d.request_id="";
   d.zone_id="";d.district="";d.street="";d.number="";d.reference="";
   d.selected_address_key="";d.saved_address_offered=false;d.awaiting_saved_address=false;
  }
  // A previous cash tender is retained and the quote is recalculated. If the
  // new total exceeds the tender, request a new amount before review.
  if(d.payment==="Dinheiro"&&d.cash_change_answered===true&&
    Number(d.change_for)>0){
   try{
    const priced=quoteDraft(d,ctx);
    if(priced.total!==null&&Number(d.change_for)<priced.total){
     d.change_for=0;d.cash_change_answered=false;
    }
   }catch{d.change_for=0;d.cash_change_answered=false;}
  }
  return {handled:true,result:checkoutContinuation(d,ctx,mode)};
 }
 // Even if the LLM calls the utterance "chat", a reply to the troco
 // question must finish the checkout rather than looping on payment.
 if(stage==="change"&&d.payment==="Dinheiro"){
  const normalized=original.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const tender=cashTenderAmount(original);
  if(/^(nao|n|sem troco|nao precisa|nao quero|nao obrigado|nao obrigada)$/.test(normalized)||
    tender!==null){
   const toEngine=tender===null?original:String(tender).replace(".",",");
   return {handled:true,result:nextCommerceTurn({stage,draft:d},toEngine,ctx,mode)};
  }
 }
 if(d.channel==="delivery"&&["zone","district","address","name"].includes(stage)&&
    ctx.customerProfile?.addresses?.length&&d.awaiting_saved_address){
  const selected=selectSavedAddress(ctx.customerProfile,original);
  if(selected){
   const reused=useStoredDeliveryAddress(d,ctx.customerProfile,selected);
   if(reused){
    reused.saved_address_offered=true;reused.awaiting_saved_address=false;
    reused.checkout_started=true;
    return {handled:true,result:checkoutContinuation(reused,ctx,mode)};
   }
  }
  if(refusesSavedAddress(original)){
   // Never combine old street/number with a different district or new address.
   Object.assign(d,{awaiting_saved_address:false,saved_address_offered:true,
    zone_id:"",district:"",street:"",number:"",reference:"",selected_address_key:""});
   return {handled:true,result:result("zone",d,"Sem problema! Qual *bairro* será a nova entrega? 😊")};
  }
  if(wantsSavedAddress(original)||/^\d{1,2}$/.test(original.trim())){
   return {handled:true,result:result(stage,d,savedAddressQuestion(ctx.customerProfile))};
  }
  // Other text is validated by the canonical zone/address parser below.
  d.awaiting_saved_address=false;
  d.saved_address_offered=true;
 }
 // A complete WhatsApp message may supply several facts at once, including
 // address + name + payment in separate lines. Only validated fields are kept.
 if(["zone","district","address","name","payment","cart"].includes(stage)&&
   d.channel==="delivery"){
  const bundle=extractCheckoutBundle(original);
  if(bundle.address){
   d.street=bundle.address.street;d.number=bundle.address.number;d.reference=bundle.address.reference||"";
   const suppliedName=nameFromText(bundle.other);
   if(suppliedName)d.name=suppliedName;
   const paid=hasPaymentIntent(bundle.other,"name")?paymentFromText(bundle.other,methods):"";
   if(paid){
    if(d.payment!==paid)d.cash_change_answered=paid!=="Dinheiro";
    d.payment=paid;
   }
   d.checkout_started=true;
   return {handled:true,result:checkoutContinuation(d,ctx,mode)};
  }
 }
 // Street/house/block may be sent in successive messages. These are verified
 // address fragments, not arbitrary prose copied into the street field.
 if(d.channel==="delivery"&&["zone","district","address","name","payment","cart"].includes(stage)){
  const parts=extractAddressFragments(original,{street:d.street});
  if(parts){
   if(parts.street)d.street=parts.street;
   if(parts.number)d.number=parts.number;
   if(parts.reference)d.reference=parts.reference;
   d.checkout_started=true;
   return {handled:true,result:checkoutContinuation(d,ctx,mode)};
  }
 }
 // A payment sent while the customer is typing the address must be retained.
 // Require an isolated, unequivocal method; e.g. a street named "Rua Pix"
 // is never a payment instruction.
 const isolatedPayment=/^(?:pix|dinheiro|em dinheiro|cart[aã]o|cart[aã]o de cr[eé]dito|cart[aã]o de d[eé]bito|cr[eé]dito|d[eé]bito|vou pagar (?:no|com|por|em) (?:pix|dinheiro|cart[aã]o)|pago (?:no|com|por|em) (?:pix|dinheiro|cart[aã]o))$/i.test(original);
 if(isolatedPayment&&d.channel&&Array.isArray(d.cart)&&d.cart.length&&
  ["zone","district","address","name","payment","cart"].includes(stage)){
  const method=paymentFromText(original,methods);
  if(method){
   d.payment=method;
   d.cash_change_answered=method!=="Dinheiro";
   d.checkout_started=true;
   return {handled:true,result:checkoutContinuation(d,ctx,mode)};
  }
 }
 // If address arrives before the client specifies which neighborhood it is in,
 // remember it and ask only for the missing zone. No delivery fee is guessed.
 if(["zone","district"].includes(stage)&&!d.street&&!d.number){
  const address=streetNumberFromText(original);
  if(address){
   d.street=address.street;d.number=address.number;
   return {handled:true,result:result(stage,d,"Rua e número anotados! 😊 Só preciso do *bairro* para conferir a entrega.")};
  }
 }
 // WhatsApp webhooks can arrive in a burst: a customer may send "Rua C, 11"
 // and "Jacob" before the prior response reaches their phone. Remember a
 // clear standalone name even if the address turn is currently in flight.
 if(stage==="address"&&!d.name&&!/\b(rua|avenida|av\.?|travessa|estrada|alameda|quadra|condominio|residencial|bairro)\b/i.test(original)
  &&!/\d/.test(original)){
  const name=nameFromText(original);
  if(name){
   d.name=name;
   return {handled:true,result:result("address",d,"Obrigada, *"+name+"*! 😊 Só falta a *rua e número* para entrega.")};
  }
 }
 if(stage==="review"){
  // An explicit approval is enough: only the canonical checkout may register.
  if(checkoutApproval(original)){
   return {handled:true,result:nextCommerceTurn({stage,draft:d},"CONFIRMAR",ctx,mode)};
  }
  if(hasPaymentIntent(original,stage)){
   const newPayment=paymentFromText(original,methods);
   if(newPayment&&newPayment!==d.payment){
    d.payment=newPayment;
    d.cash_change_answered=newPayment==="Dinheiro"?false:true;
    const fresh=nextCommerceTurn({stage:"payment",draft:d},newPayment,ctx,mode);
    return {handled:true,result:fresh};
   }
  }
  return {handled:false,previous:{stage,draft:d}};
 }
 const paymentIntent=hasPaymentIntent(original,stage);
 const method=paymentIntent?paymentFromText(original,methods):"";
 const possibleName=(stage==="name"||Boolean(method))?nameFromText(original):"";
 if(["name","payment","cart"].includes(stage)&&(
  method||(stage==="name"&&possibleName)
  )){
  if(possibleName)d.name=possibleName;
  if(method){
   d.payment=method;
   if(method!=="Dinheiro")d.cash_change_answered=true;
   else d.cash_change_answered=false;
  }
  if(stage==="cart"&&!d.channel&&!d.checkout_started&&!d.name){
   return {handled:false,previous:{stage,draft:d}};
  }
  d.checkout_started=true;
  return {handled:true,result:checkoutContinuation(d,ctx,mode)};
 }
 // If the client says 'confirma' before a real review exists, show the
 // single canonical review (or missing detail). Never submit a speculative cart.
 if(stage==="cart"&&checkoutApproval(original)&&d.cart?.length){
  d.checkout_started=true;
  return {handled:true,result:checkoutContinuation(d,ctx,mode)};
 }
 // The customer can repeat 'retirada' without losing their earlier choice.
 if((plan?.intent==="pickup"&&d.channel==="pickup")||
  (plan?.intent==="delivery"&&d.channel==="delivery")){
  d.checkout_started=true;
  return {handled:true,result:checkoutContinuation(d,ctx,mode)};
 }
 return {handled:false,previous:{stage,draft:d}};
}
export function reconcileCompletedStep(step,ctx,mode="test"){
 if(!step||step.shouldCreate||["review","submitting","done","product","complement","complement_pair","upsell"].includes(step.stage))return step;
 const d=step.draft||{};
 if(step.stage==="cart"&&(d.checkout_started||d.channel))return checkoutContinuation(d,ctx,mode);
 if(step.stage==="zone"&&d.channel==="delivery"&&ctx.customerProfile?.addresses?.length&&!d.zone_id&&!d.saved_address_offered){
  d.saved_address_offered=true;d.awaiting_saved_address=true;
  if(ctx.customerProfile.name&&!d.name)d.name=ctx.customerProfile.name;
  return result("zone",d,savedAddressQuestion(ctx.customerProfile));
 }
 if(step.stage==="address"&&d.street&&d.number)return checkoutContinuation(d,ctx,mode);
 if(step.stage==="name"&&d.name)return checkoutContinuation(d,ctx,mode);
 if(step.stage==="payment"&&d.payment)return checkoutContinuation(d,ctx,mode);
 if(step.stage==="channel"&&d.channel)return checkoutContinuation(d,ctx,mode);
 return step;
}

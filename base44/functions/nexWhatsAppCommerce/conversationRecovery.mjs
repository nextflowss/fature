// Deterministic recovery for routine WhatsApp navigation. Never submit an
// order, change totals or lose an unfinished cart because of a greeting.
import {freshDraft,nextCommerceTurn,presentProducts,presentReview,presentGroup,activeGroups,greetingIntent,normalizeText} from "./commerceModel.mjs";
import {checkoutContinuation} from "./checkoutAgentBridge.mjs";
import {storeMenuUrl} from "./salesStrategy.mjs";
const result=(stage,draft,reply)=>({stage,draft,reply,shouldCreate:false});
export const wantsMenuLink=input=>{
 const t=normalizeText(input).replace(/[!?.,;:]+/g," ").replace(/\s+/g," ").trim();
 return t.length<=160&&(
  /^(?:me )?(?:manda|envia|mostra|passa|manda ai|envia ai)\s+(?:(?:o|a|um)\s+)?(?:link|cardapio|catalogo)(?:\s+(?:do|de)\s+(?:cardapio|catalogo|menu))?$/.test(t)||
  /^(?:quero|gostaria de|pode)\s+(?:ver|receber|ter|mandar|enviar)\s+(?:(?:o|a|um)\s+)?(?:link|cardapio|catalogo|menu)(?:\s+(?:do|de)\s+(?:cardapio|catalogo|menu))?$/.test(t)||
  /^(?:link|cardapio|catalogo|menu)(?:\s+por favor)?$/.test(t)
 );
};
export const wantsNewOrder=input=>{
 const t=normalizeText(input).replace(/[.!?]+$/,"");
 return /^(?:quero|gostaria de|vou|vamos|preciso|pode ser|pode abrir|bora)\s+(?:fazer |iniciar |abrir )?(?:(?:um|outro|novo)\s+)?pedido$/.test(t)||
  /^(?:novo pedido|outro pedido|comecar novo pedido|comecar outro pedido|novo atendimento)$/.test(t);
};
const newConfirmation=input=>/^(?:novo|novo pedido|outro|outro pedido|comecar novo|comecar outro|quero novo|quero outro|sim novo)$/.test(normalizeText(input));
const continueConfirmation=input=>/^(?:continuar|continuar pedido|continuar o pedido|anterior|pedido anterior|o anterior|seguir com o anterior)$/.test(normalizeText(input));
const hasCart=d=>Array.isArray(d?.cart)&&d.cart.length>0;
const hasPending=d=>Boolean(d?.pending?.product_id)||(Array.isArray(d?.queued_products)&&d.queued_products.length>0);
const hasUnfinished=d=>hasCart(d)||hasPending(d);
export function canonicalConversationTurn({stage="start",draft={},message="",ctx={},lastReply="",mode="test"}){
 const d={...freshDraft(),...draft};
 const t=normalizeText(message);
 const link=storeMenuUrl(ctx.store||{});
 if(wantsMenuLink(message)){
  return result(stage,d,link?
   "👉 *Cardápio da "+String(ctx.store?.display_name||"loja").slice(0,75)+"*\n"+
   link+"\n\nSe preferir, continuo seu atendimento aqui pelo WhatsApp. 😊":
   "O link do cardápio ainda não está disponível. Posso mostrar os itens ativos por aqui.");
 }
 if(d.confirm_new_order){
  if(newConfirmation(message)){
   const fresh={...freshDraft(),followup_opt_out:Boolean(d.followup_opt_out)};
   const welcome=nextCommerceTurn({stage:"start",draft:fresh},"oi",ctx,mode);
   return {...welcome,stage:"product",draft:{...welcome.draft,confirm_new_order:false}};
  }
  if(continueConfirmation(message)){
   d.confirm_new_order=false;
   if(stage==="review"){
    try{return result("review",d,presentReview(d,ctx))}catch{}
   }
   if(hasCart(d))return checkoutContinuation(d,ctx,mode);
   return result("product",d,presentProducts(ctx.products||[],ctx.profile||{},ctx.store||{}));
  }
  return result(stage,d,"Você prefere *continuar o pedido anterior* ou *começar um novo*? 😊");
 }
 if(wantsNewOrder(message)){
  if(hasUnfinished(d)&&!["done","start"].includes(stage)){
   d.confirm_new_order=true;
   return result(stage,d,"Você tem um pedido em andamento. Quer *continuar* ou *começar um novo*? 😊");
  }
  const welcome=nextCommerceTurn({stage:"start",draft:{
   ...freshDraft(),followup_opt_out:Boolean(d.followup_opt_out)
  }},"oi",ctx,mode);
  return {...welcome,stage:"product"};
 }
 if(greetingIntent(t)){
  if(stage==="review"&&hasCart(d)){
   try{return result(stage,d,"Olá! 😊 Seu pedido continua aguardando confirmação.\n\n"+presentReview(d,ctx))}
   catch{return result(stage,d,"Oi! 😊 Seu pedido continua em aberto. Quer *continuar* ou *começar um novo*?");}
  }
  if(hasUnfinished(d)&&stage!=="done"){
   if(["complement","complement_pair"].includes(stage)&&d.pending?.product_id){
    const groups=activeGroups(ctx.groups||[],d.pending.product_id)
     .sort((a,b)=>Number(/sabor/i.test(b.name))-Number(/sabor/i.test(a.name)));
    const selected=new Set((d.pending.selections||[]).map(x=>String(x.group_id)));
    const pending=groups.find(g=>!selected.has(String(g.id)));
    const product=(ctx.products||[]).find(p=>String(p.id)===String(d.pending.product_id));
    if(pending)return result(stage,d,"Oi! 😊 Vamos continuar sua escolha.\n\n"+
     presentGroup(pending,ctx.profile||{},"",product?.name||""));
   }
   if(["channel","zone","district","address","name","payment","change"].includes(stage)){
    const continued=checkoutContinuation(d,ctx,mode);
    return {...continued,reply:"Oi! 😊 Seu pedido continua salvo.\n\n"+continued.reply};
   }
   if(stage==="cart"&&d.channel){
    // An earlier session may already contain all checkout facts even though
    // its stage is stale. Repair name/payment and continue from the REAL next
    // missing detail instead of reopening the sales conversation.
    const continued=checkoutContinuation(d,ctx,mode);
    return {...continued,reply:"Oi! 😊 Seu pedido continua salvo.\n\n"+continued.reply};
   }
   if(stage==="cart"||stage==="upsell")
    return result(stage,d,"Oi! 😊 Seu carrinho continua salvo. Quer acrescentar algo ou já podemos seguir?");
   return result(stage,d,"Oi! 😊 Continuamos seu pedido de onde paramos. Pode responder à última escolha.");
  }
  const welcome=nextCommerceTurn({stage:"start",draft:{
   ...freshDraft(),followup_opt_out:Boolean(d.followup_opt_out)
  }},"oi",ctx,mode);
  return {...welcome,stage:"product"};
 }
 return null;
}
const generic=value=>/\b(?:me conta o que voce procura|como posso te ajudar|me diz o que voce quer)\b/.test(normalizeText(value));
export function preventGenericReplyLoop({step,previousReply="",ctx={},mode="test"}){
 if(!step||step.shouldCreate===true||!step.reply||!generic(step.reply)||!generic(previousReply))return step;
 if(hasCart(step.draft)){
  if(step.stage==="review"){
   try{return {...step,reply:"Continuamos com seu pedido anterior. 😊\n\n"+presentReview(step.draft,ctx)}}
   catch{return {...step,reply:"Tenho seu carrinho salvo. Quer *continuar* ou *começar um novo*?"};}
  }
  if(["channel","zone","district","address","name","payment","change"].includes(step.stage))
   return checkoutContinuation(step.draft,ctx,mode);
  return {...step,reply:"Tenho seu pedido em andamento. 😊 Quer acrescentar algo ou já podemos seguir?"};
 }
 return {...step,stage:"product",reply:presentProducts(ctx.products||[],ctx.profile||{},ctx.store||{})};
}

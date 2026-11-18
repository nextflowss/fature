// Post-sale intent recognition never mutates a live order. A recorded sale is
// not a chat draft; "cancela meu pedido" must not silently reset the session.
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().trim().replace(/[!?.,;:]+/g," ").replace(/\s+/g," ");
export function postSaleIntent(text){
 const t=norm(text);
 if(/\b(cancelar|cancela|cancele|desistir|desisto)\b.*\b(pedido|compra|comanda)\b|\b(pedido|compra|comanda)\b.*\b(cancelar|cancelamento)\b/.test(t))return "cancel_request";
 if(/\b(previsao|chegada|quanto tempo|tempo de entrega|vai demorar|demora|quando chega|prazo|estimativa)\b/.test(t))return "eta";
 if(/\b(onde esta meu pedido|qual status|status do pedido|meu pedido chegou|acompanhar pedido)\b/.test(t))return "status";
 return "";
}
export function isUnfinishedCart(stage,draft){
 return ["product","cart","complement","complement_pair","upsell","channel","zone","district","address","name","payment","change","review"].includes(stage)
  &&(Boolean(draft?.pending)||(draft?.queued_products||[]).length>0||(draft?.cart||[]).length>0);
}
export function explainPostSale({kind,order,verified,store}){
 if(!verified)return "Não consegui conferir com segurança sua comanda agora. 🙏 A equipe da loja pode verificar pelo número usado no pedido.";
 if(!order)return "Ainda não encontrei uma comanda de hoje neste número. Se pediu por outro telefone, a equipe pode conferir. 😊";
 const id=String(order.id||"").slice(-6).toUpperCase();
 const ticket=Number(order.ticket_number);
 const ticketLine=Number.isSafeInteger(ticket)&&ticket>0?"🎫 *Senha "+ticket+"*\n":"";
 const state=String(order.status||"");
 const labels={received:"recebido, aguardando aceite",preparing:"aceito, em preparação",
  ready:"pronto",out_for_delivery:"a caminho",completed:"concluído",cancelled:"cancelado"};
 const label=labels[state]||"registrado, aguardando confirmação de status";
 if(kind==="cancel_request"){
  if(state==="cancelled")return ticketLine+"A comanda *#"+id+"* já consta como cancelada no sistema. ✅";
  if(state==="completed")return ticketLine+"A comanda *#"+id+"* consta como concluída. Não posso registrar um cancelamento por aqui; fale com a loja para avaliar.";
  return ticketLine+"Sua comanda *#"+id+"* está *"+label+"*. Para cancelar um pedido registrado, é necessária a confirmação da equipe. *Não cancelei sua compra.* 🙏";
 }
 if(kind==="eta"){
  if(state==="completed")return ticketLine+"Sua comanda *#"+id+"* consta como concluída. ✅ Se ainda não recebeu, avise a equipe.";
  if(state==="cancelled")return ticketLine+"Sua comanda *#"+id+"* foi cancelada; não há entrega em andamento.";
  const eta=String(store?.estimated_delivery_time||"").trim().slice(0,45);
  const base="A comanda *#"+id+"* está *"+label+"*. 😊";
  return eta?ticketLine+base+"\nA estimativa geral da loja é de *"+eta+"*; o horário exato de chegada ainda não foi confirmado.":
   ticketLine+base+"\nNão tenho uma previsão de chegada confirmada neste momento; a loja pode informar o prazo.";
 }
 return ticketLine+"✅ Sua comanda *#"+id+"* está *"+label+"*. 😊";
}

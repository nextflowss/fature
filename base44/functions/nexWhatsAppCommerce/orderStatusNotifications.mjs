// Transactional WhatsApp notices only after an order's persisted status changes.
// The order ID remains authoritative; a daily ticket is customer-facing display.
import {canonicalBrazilianPhone} from "./orderLookup.mjs";
const fmt=o=>{
 const ticket=Number(o?.ticket_number);
 const publicId=Number.isSafeInteger(ticket)&&ticket>0?"*Senha "+ticket+"*":"*Comanda #"+String(o.id||"").slice(-6).toUpperCase()+"*";
 return publicId;
};
export function orderStatusNotice(order){
 if(!order||!canonicalBrazilianPhone(order.customer_phone))return "";
 const id=fmt(order),type=order.fulfillment_type;
 switch(order.status){
  case "preparing":return "✅ "+id+" aceita pela loja!\nSeu pedido entrou em preparação. 😊";
  case "ready":return type==="pickup"?
   "🛍️ "+id+" está pronta!\nVocê já pode retirar na loja. 😊":
   "🍽️ "+id+" está pronta!\nAguardando saída para entrega.";
  case "out_for_delivery":return type==="delivery"?
   "🛵 "+id+" saiu para entrega!\nSeu pedido está a caminho. 😊":"";
  case "completed":return "✅ "+id+" foi concluída.\nObrigada pela preferência! 😊";
  case "cancelled":return "❌ "+id+" foi cancelada no sistema.\nSe precisar de ajuda, fale com a loja.";
  default:return "";
 }
}
export function statusNotificationEligible(order,status){
 return Boolean(order&&order.status===status&&order.payment_status!=="invalid"&&
  order.status_last_notified!==status&&order.status_notification_claim!==status&&
  order.status_notification_claim!=="failed:"+status&&orderStatusNotice(order));
}
// CAS claims before transport: duplicate workflow triggers cannot deliver twice.
// If the provider fails, do not guess delivery; an operator can investigate the failure.
export async function claimOrderStatusNotification(entity,order,status){
 if(!statusNotificationEligible(order,status))return false;
 const result=await entity.updateMany({
  id:order.id,organization_id:order.organization_id,status,
  updated_date:order.updated_date,
  status_notification_claim:order.status_notification_claim===undefined?{$exists:false}:order.status_notification_claim
 },{$set:{status_notification_claim:status}});
 return result?.updated===1;
}

// Transactional WhatsApp notices only after an order's persisted status changes.
// The order ID remains authoritative; a daily ticket is customer-facing display.
import {canonicalBrazilianPhone} from "./orderLookup.mjs";
import {formatCustomerOrderMessage} from "./orderMessageFormat.mjs";
export function orderStatusNotice(order,store={}){
 if(!order||!canonicalBrazilianPhone(order.customer_phone))return "";
 return formatCustomerOrderMessage(order,{event:order.status,store});
}
export function statusNotificationEligible(order,status){
 return Boolean(["preparing","ready","out_for_delivery","cancelled"].includes(status)&&order&&order.status===status&&order.payment_status!=="invalid"&&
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

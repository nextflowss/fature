// Single contract copied to Base44 function bundles; CI verifies byte equality.
// No billing-provider call, no API key and no implicit activation.
export function competence(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit"}).formatToParts(now);
 return parts.find(p=>p.type==="year").value+"-"+parts.find(p=>p.type==="month").value;
}
export function baseFeeCents(revenueCents){
 if(!Number.isSafeInteger(revenueCents)||revenueCents<0)throw Error("INVALID_REVENUE");
 return revenueCents<=200000?0:revenueCents<500000?6990:12990;
}
export function billingQuote(revenueCents,agentActive=false){
 const base=baseFeeCents(revenueCents);
 const agent=agentActive&&base>0?18990:0;
 return {revenue_cents:revenueCents,base_fee_cents:base,eligible:base>0,agent_fee_cents:agent,total_cents:base+agent};
}
export const rowsOf=value=>{
 const rows=Array.isArray(value)?value:value?.items;
 if(!Array.isArray(rows))throw Error("INVALID_BILLING_RESPONSE");
 return rows;
};
export async function activeTenant(svc,org){
 const result=await svc.Tenant.filter({organization_id:org,active:true},{limit:2});
 const rows=rowsOf(result);
 if(result?.has_more===true||rows.length!==1||rows[0].organization_id!==org||rows[0].active!==true)throw Error("INACTIVE_OR_AMBIGUOUS_TENANT");
 return rows[0];
}
export async function agentMonth(svc,org,month=competence()){
 const result=await svc.FatureAgentMonth.filter({organization_id:org,competence:month},{limit:2});
 const rows=rowsOf(result);
 if(result?.has_more===true||rows.length>1||rows.some(row=>row.organization_id!==org||row.competence!==month))throw Error("AMBIGUOUS_AGENT_MONTH");
 return rows[0]||null;
}
export function validPaymentReference(value){
 return typeof value==="string"&&value.trim().length>=4&&value.trim().length<=120;
}
export function validConfirmedAt(value){
 const day=typeof value==="string"&&/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.exec(value)?.[1];
 if(!day||!Number.isFinite(Date.parse(value)))return false;
 const midnight=new Date(day+"T00:00:00Z");
 return Number.isFinite(midnight.getTime())&&midnight.toISOString().slice(0,10)===day;
}
export function validAgentReceipt(row){
 return Boolean(row&&row.amount_cents===18990&&validPaymentReference(row.payment_reference)&&validConfirmedAt(row.confirmed_at));
}
export function confirmedAgent(row,month=competence()){
 return Boolean(row&&row.competence===month&&row.state==="paid"&&[6990,12990].includes(row.eligible_base_fee_cents)&&validAgentReceipt(row));
}
export async function agentAllowed(svc,org){
 try{
  await activeTenant(svc,org);
  return confirmedAgent(await agentMonth(svc,org));
 }catch{return false;}
}
export function noticeEnabled(conn,status){
 return Boolean(conn&&conn.status==="connected"&&conn.status_notifications_enabled===true&&["preparing","ready","out_for_delivery","cancelled"].includes(status));
}

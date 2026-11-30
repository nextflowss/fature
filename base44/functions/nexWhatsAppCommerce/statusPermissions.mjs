// Authorize notices using current tenant membership, not the browser or a stale role label.
import {resolveTenantAccess} from "./tenantAccess.mjs";
export async function canNotifyOrderStatus(b44,user,organizationId,status){
 const org=String(organizationId||"");
 if(!org||!user||!["preparing","ready","out_for_delivery","cancelled"].includes(status))return false;
 if(user.role==="admin")return true;
 try{
  const access=await resolveTenantAccess(b44.asServiceRole.entities,user,org);
  if(!access)return false;
  const member=access.membership;
  if(member.access_role==="owner")return true;
  if(member.access_role!=="staff")return false;
  return status==="cancelled"?member.can_cancel_orders===true:member.can_operate_kitchen===true;
 }catch{return false;}
}

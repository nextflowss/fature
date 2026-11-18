// A real order transition may be reported only by a tenant operator authorized
// for the corresponding operation, or by the app admin. No anonymous sender.
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
export async function canNotifyOrderStatus(b44,user,organizationId,status){
 const org=String(organizationId||"");
 if(!org||!user||!["preparing","ready","out_for_delivery","completed","cancelled"].includes(status))return false;
 if(user.role==="admin")return true;
 const email=String(user.email||"").trim().toLowerCase();
 if(!email)return false;
 const members=rows(await b44.asServiceRole.entities.TenantMembership.filter({
  organization_id:org,user_email:email,active:true
 },{limit:3}));
 if(members.length!==1)return false;
 const member=members[0];
 if(member.access_role==="owner")return true;
 if(member.access_role!=="staff")return false;
 return status==="cancelled"?member.can_cancel_orders===true:member.can_operate_kitchen===true;
}

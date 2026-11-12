export const items=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
export async function ownerAuthorized(base44,user,organizationId){
 if(!user||!organizationId)return false;
 if(user.role==='admin')return true;
 const email=String(user.email||'').trim().toLowerCase();
 if(!email)return false;
 const membership=items(await base44.asServiceRole.entities.TenantMembership.filter({organization_id:organizationId,user_email:email,access_role:'owner',active:true},{limit:2}));
 return membership.length===1;
}

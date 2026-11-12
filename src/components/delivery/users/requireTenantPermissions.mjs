import {permissionsForMembership} from "./teamPermissions.mjs";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
export async function requireTenantPermissions(base44,user,organizationId,keys){
  if(user?.role==="admin")return true;
  const email=String(user?.email||"").trim().toLowerCase();
  if(!email||!organizationId||!Array.isArray(keys)||keys.length===0)return false;
  const members=rows(await base44.asServiceRole.entities.TenantMembership.filter(
    {organization_id:organizationId,user_email:email,active:true},{limit:3}
  ));
  if(members.length!==1)return false;
  const perms=permissionsForMembership(members[0],false);
  return keys.every(key=>perms[key]===true);
}

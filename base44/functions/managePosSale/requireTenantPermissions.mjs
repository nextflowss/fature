import {permissionsForMembership} from "./teamPermissions.mjs";
import {resolveTenantAccess} from "./tenantAccess.mjs";
export async function requireTenantPermissions(base44,user,organizationId,keys){
  if(!user||!organizationId||!Array.isArray(keys)||keys.length===0)return false;
  if(user.role==="admin")return true;
  try{
    const access=await resolveTenantAccess(base44.asServiceRole.entities,user,organizationId);
    if(!access)return false;
    const perms=permissionsForMembership(access.membership,false);
    return keys.every(key=>Object.hasOwn(perms,key)&&perms[key]===true);
  }catch{return false;}
}

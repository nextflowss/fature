import {tenantOwnerAuthorized} from "./tenantAccess.mjs";
export const items=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
export async function ownerAuthorized(base44,user,organizationId){
 return tenantOwnerAuthorized(base44,user,organizationId);
}

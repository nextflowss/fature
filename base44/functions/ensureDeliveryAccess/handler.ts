import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";
import { resolveTenantAccess } from "./tenantAccess.mjs";

const integer=(value:unknown)=>{
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>=0?n:0;
};
const reply=(body:Record<string,unknown>,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});

export async function handleRequest(req:Request){
 if(req.method!=="POST")return Response.json({ok:false,error:"METHOD_NOT_ALLOWED"},{status:405,headers:{Allow:"POST","cache-control":"no-store"}});
 try{
  const base44=createClientFromRequest(req);
  const currentUser=await base44.auth.me().catch(()=>null);
  if(!currentUser?.id)return reply({ok:false,error:"AUTH_REQUIRED"},401);
  // Preserve the platform support role; ordinary users cannot choose their company.
  if(currentUser.role==="admin")return reply({ok:true,changed:false,support:true});
  const svc=base44.asServiceRole.entities;
  const access=await resolveTenantAccess(svc,currentUser);
  if(!access){
   // Clear stale persisted scope on authoritative rejection. A lookup error throws
   // before this branch, so a transient outage never deprovisions a valid account.
   if(currentUser.organization_id||Number(currentUser.store_id||0)!==0){
    await svc.User.update(String(currentUser.id),{organization_id:"",store_id:0});
   }
   return reply({ok:false,error:"TENANT_MEMBERSHIP_NOT_FOUND"},403);
  }
  const organizationId=access.tenant.organization_id;
  const storeId=integer(access.tenant.store_id);
  if(currentUser.organization_id===organizationId&&Number(currentUser.store_id||0)===storeId)
   return reply({ok:true,changed:false,organization_id:organizationId,store_id:storeId});
  const updated=await svc.User.update(String(currentUser.id),{organization_id:organizationId,store_id:storeId});
  if(updated?.organization_id!==organizationId||Number(updated?.store_id??-1)!==storeId)
   return reply({ok:false,error:"TENANT_ACCESS_FAILED"},503);
  return reply({ok:true,changed:true,organization_id:organizationId,store_id:storeId});
 }catch{
  console.error("ensure_delivery_access_error");
  return reply({ok:false,error:"DELIVERY_ACCESS_FAILED"},503);
 }
}

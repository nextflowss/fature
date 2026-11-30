// Faturê: authoritative live membership + active tenant; never trust a client-selected organization.
export function tenantRows(response){
 const rows=Array.isArray(response)?response:response?.items;
 if(!Array.isArray(rows))throw Error("TENANT_LOOKUP_INVALID");
 return {rows,more:response?.has_more===true};
}

// An inactive membership keeps its permanent company reservation.
// Ambiguous history never grants or transfers access.
export async function readTenantBinding(svc,emailValue){
 const email=String(emailValue||"").trim().toLowerCase();
 if(!email)return {state:"conflict",membership:null};
 const result=tenantRows(await svc.TenantMembership.filter({user_email:email},{limit:3}));
 if(result.more||result.rows.length>1)return {state:"conflict",membership:null};
 if(result.rows.length===0)return {state:"unbound",membership:null};
 const membership=result.rows[0],org=membership?.organization_id;
 if(String(membership?.user_email||"").trim().toLowerCase()!==email||
    !["owner","staff"].includes(membership?.access_role)||
    typeof membership?.active!=="boolean"||
    typeof org!=="string"||!org||org!==org.trim()||org.length>120)
  return {state:"conflict",membership:null};
 return {state:"bound",membership};
}

export async function resolveTenantAccess(svc,user,expectedOrganization){
 const email=String(user?.email||"").trim().toLowerCase();
 if(!email||user?.role!=="user")return null;
 const binding=await readTenantBinding(svc,email);
 if(binding.state!=="bound"||binding.membership.active!==true)return null;
 const membership=binding.membership;
 const org=membership.organization_id;
 if(expectedOrganization!==undefined&&expectedOrganization!==org)return null;
 const tenantResult=tenantRows(await svc.Tenant.filter({organization_id:org,active:true},{limit:2}));
 if(tenantResult.more||tenantResult.rows.length!==1)return null;
 const tenant=tenantResult.rows[0];
 if(tenant?.active!==true||tenant.organization_id!==org)return null;
 return {membership,tenant};
}

export async function tenantOwnerAuthorized(b44,user,org){
 if(!user||typeof org!=="string"||!org)return false;
 if(user.role==="admin")return true;
 try{
   const access=await resolveTenantAccess(b44.asServiceRole.entities,user,org);
   return access?.membership?.access_role==="owner";
 }catch{return false;}
}

// Faturê: authoritative live membership + active tenant; never trust a client-selected organization.
export function tenantRows(response){
 const rows=Array.isArray(response)?response:response?.items;
 if(!Array.isArray(rows))throw Error("TENANT_LOOKUP_INVALID");
 return {rows,more:response?.has_more===true};
}

export async function resolveTenantAccess(svc,user,expectedOrganization){
 const email=String(user?.email||"").trim().toLowerCase();
 if(!email||user?.role!=="user")return null;
 // Invitation workflow permits one active company per email. Never select first of many.
 const result=tenantRows(await svc.TenantMembership.filter({user_email:email,active:true},{limit:3}));
 if(result.more||result.rows.length!==1)return null;
 const membership=result.rows[0];
 if(membership?.active!==true||String(membership.user_email||"").trim().toLowerCase()!==email||
    !["owner","staff"].includes(membership.access_role))return null;
 const org=membership.organization_id;
 if(typeof org!=="string"||!org||org!==org.trim()||org.length>120)return null;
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

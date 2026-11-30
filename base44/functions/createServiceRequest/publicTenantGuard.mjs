// Public storefronts require a single active tenant; no customer auth needed.
export async function hasActivePublicTenant(entities,org){
 if(typeof org!=="string"||!org||org!==org.trim()||org.length>120)return false;
 try{
  const result=await entities.Tenant.filter({organization_id:org,active:true},{limit:2});
  const rows=Array.isArray(result)?result:result?.items;
  return Array.isArray(rows)&&result?.has_more!==true&&rows.length===1&&rows[0]?.organization_id===org&&rows[0]?.active===true;
 }catch{return false;}
}

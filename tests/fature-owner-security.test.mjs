import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {tenantOwnerAuthorized} from "../base44/functions/manageMerchantCatalog/tenantAccess.mjs";
const dirs=["manageCatalogPause","manageDeliveryZones","manageGeneralSettings","manageServiceRequests","manageStoreAvailability","manageStoreBranding","manageStoreDetails","manageStoreSchedule","manageTenantUsers","manageMerchantCatalog"];
test("all owner-only endpoints use the same authoritative tenant access contract",()=>{
 const canonical=fs.readFileSync("base44/functions/ensureDeliveryAccess/tenantAccess.mjs","utf8");
 for(const dir of dirs){
  const root="base44/functions/"+dir+"/";
  assert.equal(fs.readFileSync(root+"tenantAccess.mjs","utf8"),canonical,dir);
  assert.match(fs.readFileSync(root+"entry.ts","utf8"),/tenantOwnerAuthorized\(/,dir);
 }
});
test("settings, catalog and team operations cannot be authorized by stale, inactive or ambiguous membership",async()=>{
 const email="owner@example.test",user={role:"user",email};
 const member={organization_id:"shop-A",user_email:email,active:true,access_role:"owner"};
 const tenant={organization_id:"shop-A",active:true};
 const client=(members,tenants)=>({asServiceRole:{entities:{
  TenantMembership:{filter:async()=>members},Tenant:{filter:async()=>tenants}
 }}});
 assert.equal(await tenantOwnerAuthorized(client([member],[tenant]),user,"shop-A"),true);
 assert.equal(await tenantOwnerAuthorized(client([member],[tenant]),user,"shop-B"),false);
 for(const members of [[],[member,member],[{...member,active:false}],[{...member,access_role:"staff"}]])
  assert.equal(await tenantOwnerAuthorized(client(members,[tenant]),user,"shop-A"),false);
 assert.equal(await tenantOwnerAuthorized(client([member],[{...tenant,active:false}]),user,"shop-A"),false);
});

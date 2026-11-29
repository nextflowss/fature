import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {resolveTenantAccess,tenantOwnerAuthorized} from "../base44/functions/ensureDeliveryAccess/tenantAccess.mjs";
import {requireTenantPermissions} from "../base44/functions/managePosSale/requireTenantPermissions.mjs";
import {canNotifyOrderStatus} from "../base44/functions/nexWhatsAppCommerce/statusPermissions.mjs";
import {agentAllowed,competence} from "../base44/functions/manageFaturePlan/faturePlanPolicy.mjs";
const user={role:"user",email:"owner@example.test"};
const member={organization_id:"shop-A",user_email:user.email,active:true,access_role:"owner"};
const tenant={organization_id:"shop-A",active:true,store_id:0};
const svc=(members=[member],tenants=[tenant])=>({
 TenantMembership:{filter:async query=>{assert.equal(query.user_email,user.email);assert.equal(query.active,true);return {items:members};}},
 Tenant:{filter:async query=>{assert.equal(query.organization_id,"shop-A");assert.equal(query.active,true);return {items:tenants};}}
});
const client=entities=>({asServiceRole:{entities}});
test("live membership authorizes only its one active company; native store id zero is valid",async()=>{
 const entities=svc();
 assert.equal((await resolveTenantAccess(entities,user)).tenant.organization_id,"shop-A");
 assert.equal((await resolveTenantAccess(entities,user,"shop-A")).tenant.store_id,0);
 assert.equal(await resolveTenantAccess(entities,user,"shop-B"),null);
 assert.equal(await tenantOwnerAuthorized(client(entities),user,"shop-A"),true);
 assert.equal(await requireTenantPermissions(client(entities),user,"shop-B",["can_operate_pos"]),false);
});
test("inactive, duplicate, ambiguous, wrong email or unauthorized memberships fail closed",async()=>{
 for(const memberships of [[],[member,member],[member,{...member,organization_id:"shop-B"}],[{...member,active:false}],[{...member,user_email:"other@example.test"}],[{...member,access_role:"support"}]]){
  assert.equal(await resolveTenantAccess(svc(memberships),user,"shop-A"),null);
  assert.equal(await tenantOwnerAuthorized(client(svc(memberships)),user,"shop-A"),false);
 }
});
test("missing, inactive, duplicate, and mismatched tenants are denied at login and operation",async()=>{
 for(const tenants of [[],[{...tenant,active:false}],[tenant,tenant],[{...tenant,organization_id:"shop-B"}]]){
  const c=client(svc([member],tenants));
  assert.equal(await resolveTenantAccess(c.asServiceRole.entities,user),null);
  assert.equal(await requireTenantPermissions(c,user,"shop-A",["can_operate_pos"]),false);
  assert.equal(await canNotifyOrderStatus(c,user,"shop-A","ready"),false);
 }
});
test("partial lookup, malformed response, and transient outage never grant access",async()=>{
 const c=client(svc());
 c.asServiceRole.entities.TenantMembership.filter=async()=>({items:[member],has_more:true});
 assert.equal(await resolveTenantAccess(c.asServiceRole.entities,user),null);
 c.asServiceRole.entities.TenantMembership.filter=async()=>({error:"timeout"});
 await assert.rejects(resolveTenantAccess(c.asServiceRole.entities,user),/TENANT_LOOKUP_INVALID/);
 assert.equal(await tenantOwnerAuthorized(c,user,"shop-A"),false);
 c.asServiceRole.entities.TenantMembership.filter=async()=>{throw Error("offline");};
 assert.equal(await requireTenantPermissions(c,user,"shop-A",["can_operate_pos"]),false);
});
test("staff receives only recorded rights; platform admin support stays unchanged",async()=>{
 const c=client(svc([{...member,access_role:"staff",can_operate_kitchen:true}]));
 assert.equal(await tenantOwnerAuthorized(c,user,"shop-A"),false);
 assert.equal(await requireTenantPermissions(c,user,"shop-A",["can_operate_kitchen"]),true);
 assert.equal(await requireTenantPermissions(c,user,"shop-A",["can_cancel_orders"]),false);
 assert.equal(await canNotifyOrderStatus(c,user,"shop-A","ready"),true);
 assert.equal(await canNotifyOrderStatus(c,user,"shop-A","cancelled"),false);
 assert.equal(await tenantOwnerAuthorized({}, {role:"admin"},"shop-A"),true);
 assert.equal(await requireTenantPermissions({}, {role:"admin"},"shop-A",["can_operate_pos"]),true);
});
test("agent requires active unambiguous tenant and one current confirmed payment",async()=>{
 const paid={organization_id:"shop-A",competence:competence(),state:"paid",amount_cents:18990,eligible_base_fee_cents:6990,payment_reference:"test-ref",confirmed_at:new Date().toISOString()};
 const e=svc();
 e.FatureAgentMonth={filter:async()=>[paid]};
 assert.equal(await agentAllowed(e,"shop-A"),true);
 e.Tenant.filter=async()=>[{...tenant,active:false}];
 assert.equal(await agentAllowed(e,"shop-A"),false);
 e.Tenant.filter=async()=>({items:[tenant],has_more:true});
 assert.equal(await agentAllowed(e,"shop-A"),false);
 e.Tenant.filter=async()=>[tenant];
 e.FatureAgentMonth.filter=async()=>({items:[paid],has_more:true});
 assert.equal(await agentAllowed(e,"shop-A"),false);
});
test("login requires explicit success and matching persisted scope; denial clears app cache",()=>{
 const auth=fs.readFileSync("src/lib/AuthContext.jsx","utf8");
 const fn=fs.readFileSync("base44/functions/ensureDeliveryAccess/handler.ts","utf8");
 assert.match(auth,/access\?\.data\?\.ok !== true/);
 assert.match(auth,/currentUser\.organization_id !== access\.data\.organization_id/);
 assert.match(auth,/currentUser\?\.id !== checkedUserId/);
 assert.match(auth,/queryClientInstance\.clear\(\);\s*setUser\(null\)/);
 assert.match(fn,/resolveTenantAccess\(svc,currentUser\)/);
 assert.match(fn,/organization_id:"",store_id:0/);
 assert.match(fn,/updated\?\.organization_id!==organizationId/);
 assert.doesNotMatch(fn,/memberships\?\.\[0\]/);
});
test("isolated Base44 bundles use identical authorization contract",()=>{
 const canonical=fs.readFileSync("base44/functions/ensureDeliveryAccess/tenantAccess.mjs","utf8");
 for(const dir of ["manageNex","manageNexWhatsApp","nexWhatsAppCommerce","previewNex","manageBoardOrder","manageKitchen","managePosSale","getMyDeliveryPermissions","manageFaturePlan"])
  assert.equal(fs.readFileSync("base44/functions/"+dir+"/tenantAccess.mjs","utf8"),canonical,dir);
 assert.equal(fs.readFileSync("src/components/delivery/users/tenantAccess.mjs","utf8"),canonical);
});


test("credentials, billing rights and private agent state remain admin-only at entity level",()=>{
 for(const name of ["IntegrationCredential","NexWhatsAppConnection","FatureAgentMonth","NexCommerceSession","NexWhatsAppInbox","NexWhatsAppTypingState","NexCommerceLearning","NexProfile"]){
  const schema=JSON.parse(fs.readFileSync("base44/entities/"+name+".jsonc","utf8"));
  for(const operation of ["create","read","update","delete"])
   assert.deepEqual(schema.rls[operation],{user_condition:{role:"admin"}},name+":"+operation);
 }
 const user=JSON.parse(fs.readFileSync("base44/entities/User.jsonc","utf8"));
 for(const field of ["organization_id","store_id"])
  assert.deepEqual(user.properties[field].rls.update,{user_condition:{role:"admin"}});
});


// Fature Lote 01: direct operational writes must match AGENTS.md.
for (const name of ["Payable", "OperationGoal"]) {
 test("L01: "+name+" direct writes are admin-only and reads remain tenant-scoped",()=>{
  const schema=JSON.parse(fs.readFileSync("base44/entities/"+name+".jsonc","utf8"));
  for(const operation of ["create","update","delete"])
   assert.deepEqual(schema.rls[operation],{user_condition:{role:"admin"}},name+":"+operation);
  assert.deepEqual(schema.rls.read,{$or:[{"data.organization_id":"{{user.data.organization_id}}"},{user_condition:{role:"admin"}}]});
 });
}

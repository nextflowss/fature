import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {DEFAULT_ROLE_PERMISSIONS,PERMISSION_KEYS,normalizeStaffPermissions,permissionsForMembership} from "../src/components/delivery/users/teamPermissions.mjs";
import {requireTenantPermissions} from "../src/components/delivery/users/requireTenantPermissions.mjs";

const read=file=>fs.readFileSync(file,"utf8");
test("manager, cashier, attendant and kitchen have explicit and different default permissions",()=>{
  assert.equal(DEFAULT_ROLE_PERMISSIONS.manager.can_cancel_orders,true);
  assert.equal(DEFAULT_ROLE_PERMISSIONS.cashier.can_change_payment,true);
  assert.equal(DEFAULT_ROLE_PERMISSIONS.cashier.can_cancel_orders,false);
  assert.equal(DEFAULT_ROLE_PERMISSIONS.attendant.can_close_table,false);
  assert.equal(DEFAULT_ROLE_PERMISSIONS.kitchen.can_operate_pos,false);
  assert.equal(DEFAULT_ROLE_PERMISSIONS.kitchen.can_operate_kitchen,true);
});
test("a staff role label alone never grants unrecorded privileges",()=>{
  const p=permissionsForMembership({active:true,access_role:"staff",staff_role:"manager"});
  for(const key of PERMISSION_KEYS) assert.equal(p[key],false);
});
test("inactive staff and support members cannot operate or manage company",()=>{
  for(const member of [{active:false,access_role:"owner"}, {active:true,access_role:"support"}, {active:false,access_role:"staff",can_operate_pos:true}]){
    const p=permissionsForMembership(member);
    assert.equal(p.can_operate_pos,false);
    assert.equal(p.can_manage_team,false);
  }
});
test("owner of a tenant can manage their team, not the application global role",()=>{
  const p=permissionsForMembership({active:true,access_role:"owner"});
  assert.equal(p.can_manage_team,true);
  assert.equal(p.can_change_payment,true);
  const staff=permissionsForMembership({active:true,access_role:"staff",can_operate_pos:true});
  assert.equal(staff.can_manage_team,false);
  assert.equal(staff.can_edit_store,false);
});
test("disabling POS automatically disables sensitive dependent permissions",()=>{
  const p=normalizeStaffPermissions({can_operate_pos:false,can_close_table:true,can_change_payment:true,can_adjust_items:true},"manager");
  assert.equal(p.can_close_table,false);
  assert.equal(p.can_change_payment,false);
  assert.equal(p.can_adjust_items,false);
});
test("backend denies a worker from different organization even if membership exists elsewhere",async()=>{
  const fake={asServiceRole:{entities:{
    TenantMembership:{filter:async query=>query.user_email==="cashier@test.com"?
      [{organization_id:"org-A",user_email:"cashier@test.com",active:true,access_role:"staff",can_operate_pos:true}]:[]},
    Tenant:{filter:async query=>query.organization_id==="org-A"?[{organization_id:"org-A",active:true}]:[]}
  }}};
  const user={role:"user",email:"cashier@test.com"};
  assert.equal(await requireTenantPermissions(fake,user,"org-A",["can_operate_pos"]),true);
  assert.equal(await requireTenantPermissions(fake,user,"org-B",["can_operate_pos"]),false);
  assert.equal(await requireTenantPermissions(fake,user,"org-A",["can_cancel_orders"]),false);
});
test("backend grants global admin operations, but denies missing accounts",async()=>{
  const fake={};
  assert.equal(await requireTenantPermissions(fake,{role:"admin"},"org",["can_operate_pos"]),true);
  assert.equal(await requireTenantPermissions(fake,{role:"user"},"org",["can_operate_pos"]),false);
});
test("invitations never give a staff member global admin or allow staff editing owner",()=>{
  const fn=read("base44/functions/manageTenantUsers/entry.ts");
  assert.match(fn,/inviteUser\(email,"user"\)/);
  assert.match(fn,/member\.access_role!=="staff"/);
  assert.match(fn,/readTenantBinding\(base44\.asServiceRole\.entities,email\)/);
  assert.match(fn,/binding\.membership\.organization_id!==org/);
  assert.match(fn,/readTenantBinding\(base44\.asServiceRole\.entities,member\.user_email\)/);
  assert.match(fn,/updated_date:expected/);
  assert.doesNotMatch(fn,/inviteUser\(email,"admin"\)/);
});
test("role checks are enforced by the server before POS, kitchen, cancellation and payment actions",()=>{
  for(const [file,perms] of [
    ["managePosSale",["can_operate_pos","can_change_payment","can_close_table","can_cancel_orders"]],
    ["manageKitchen",["can_operate_kitchen"]],
    ["manageBoardOrder",["can_change_payment","can_cancel_orders"]]
  ]){
    const fn=read("base44/functions/"+file+"/entry.ts");
    assert.match(fn,/requireTenantPermissions/);
    for(const key of perms)assert.ok(fn.includes('"'+key+'"')||fn.includes("'"+key+"'"),file+" needs "+key);
  }
});
test("general flags validate boolean values and owner membership with optimistic concurrency",()=>{
  const fn=read("base44/functions/manageGeneralSettings/entry.ts");
  assert.match(fn,/typeof flags\[key\]!=="boolean"/);
  assert.match(fn,/if\(!await tenantOwnerAuthorized\(b44,user,org\)\)return fail/);
  assert.match(fn,/updated_date:expected/);
  assert.match(fn,/updateMany/);
  const ui=read("src/components/delivery/store/GeneralSettingsFlagsPanel.jsx");
  assert.match(ui,/type="checkbox"/);
  assert.match(ui,/checked=\{flags\[key\]===true\}/);
  assert.match(ui,/e\.target\.checked/);
});
test("new online order enforces minimum, notes, optional/mandatory table contact and auto-accept on server",()=>{
  const fn=read("base44/functions/createNativeOrder/entry.ts");
  assert.match(fn,/require_delivery_minimum!==false/);
  assert.match(fn,/require_table_phone===true/);
  assert.match(fn,/show_order_notes===false/);
  assert.match(fn,/auto_accept_online_orders===true/);
  assert.match(fn,/status: latest\.items\[0\]\.auto_accept_online_orders/);
});
test("delivery zones are tenant-scoped, active and priced on server rather than from browser",()=>{
  const fn=read("base44/functions/createNativeOrder/entry.ts");
  assert.match(fn,/DeliveryZone\.filter\(\{organization_id:store\.organization_id\}/);
  assert.match(fn,/item\.id===deliveryZoneId&&item\.active!==false/);
  assert.match(fn,/toCents\(zone\?zone\.fee:store\.delivery_fee_default/);
  assert.match(fn,/checked\.items\[0\]\.updated_date!==zone\.updated_date/);
  assert.match(fn,/delivery_zone_id: fulfillmentType==="delivery"/);
  assert.doesNotMatch(fn,/Number\(body\.delivery_fee\)/);
});
test("delivery zones show selectable regions and an updated cost in customer checkout",()=>{
  const fn=read("src/components/delivery/CheckoutFlow.jsx");
  assert.match(fn,/delivery_zone_id/);
  assert.match(fn,/zonesRequired/);
  assert.match(fn,/zones\.map\(zone=>/);
  assert.match(fn,/selectedZone\?Number\(selectedZone\.fee\):null/);
  assert.match(fn,/grandTotal=deliveryFee===null\?null/);
  assert.match(fn,/Formas de pagamento não configuradas/);
  assert.match(fn,/show_order_notes!==false/);
});
test("paused last region cannot silently re-enable delivery from default rate",()=>{
  const fn=read("base44/functions/getPublicMenu/entry.ts");
  assert.match(fn,/delivery_zones_configured: zoneMode/);
  assert.match(fn,/!zoneMode \|\|/);
  assert.match(fn,/zonesResult\.items\|\|\[\]\)\.some\(z=>z\.active!==false\)/);
  const checkout=read("src/components/delivery/CheckoutFlow.jsx");
  assert.match(checkout,/!zonesRequired\|\|Boolean\(selectedZone\)/);
});
test("delivery zone manager never deletes historical references, checks owner and record versions",()=>{
  const fn=read("base44/functions/manageDeliveryZones/entry.ts");
  assert.match(fn,/if\(!await tenantOwnerAuthorized\(base44,user,org\)\)return fail/);
  assert.match(fn,/organization_id:org,updated_date:existing\.updated_date/);
  assert.match(fn,/active:action==="toggle"/);
  assert.doesNotMatch(fn,/\.delete\(/);
});
test("fixed fee and per-neighborhood fee are selected explicitly and validated on the backend",()=>{
  const schema=JSON.parse(read("base44/entities/StoreProfile.jsonc"));
  assert.deepEqual(schema.properties.delivery_fee_mode.enum,["fixed","zone"]);
  assert.equal(schema.properties.delivery_fee_mode.default,"fixed");
  const manager=read("base44/functions/manageDeliveryZones/entry.ts");
  assert.match(manager,/action==="set_mode"/);
  assert.match(manager,/enabled\.length===0/);
  assert.match(manager,/organization_id:org,updated_date:profile\.updated_date/);
  const publicMenu=read("base44/functions/getPublicMenu/entry.ts");
  assert.match(publicMenu,/delivery_zones_configured: zoneMode/);
  assert.match(publicMenu,/delivery_fee_mode: zoneMode\?"zone":"fixed"/);
  const create=read("base44/functions/createNativeOrder/entry.ts");
  assert.match(create,/if\(fulfillmentType==="delivery"&&zoneMode\)/);
  assert.match(create,/latest\.items\[0\]\.delivery_fee_mode/);
  const ui=read("src/components/delivery/store/DeliveryZonesPanel.jsx");
  assert.match(ui,/Por bairro/);
  assert.match(ui,/Taxa fixa/);
  assert.match(ui,/hasActiveZones/);
});
test("settings navigation keeps design intact and adds real user and zone panels",()=>{
  const ui=read("src/components/delivery/StorePanel.jsx");
  for(const tag of ["TenantUsersPanel","DeliveryZonesPanel","GeneralSettingsFlagsPanel","StorefrontDesignPanel","OnlineChannelControl"]){
    assert.match(ui,new RegExp(tag));
  }
  assert.match(ui,/manageStoreDetails/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {effectiveChannels,normalizeCompanySlug,validPublicSlug} from "../src/components/delivery/store/availabilityModel.mjs";
import {normalizeNative,statusForColumn} from "../src/components/delivery/orders/orderBoardModel.mjs";
const open={is_open:true,accept_delivery:true,accept_pickup:true,accept_dine_in:true,online_closure_mode:"open"};
test("all three self service channels are independently open",()=>{
  const r=effectiveChannels(open);
  assert.deepEqual([r.delivery,r.pickup,r.table],[true,true,true]);
});
test("closing delivery preserves pickup and self ordering from tables",()=>{
  const r=effectiveChannels({...open,online_closure_mode:"delivery"});
  assert.deepEqual([r.delivery,r.pickup,r.table],[false,true,true]);
});
test("closing all online modes does not mutate raw POS profile flags",()=>{
  const input={...open,online_closure_mode:"all"};
  const r=effectiveChannels(input);
  assert.equal(r.any,false);
  assert.equal(input.accept_dine_in,true);
  assert.equal(input.is_open,true);
});
test("legacy master closed prevents all new online orders",()=>{
  const r=effectiveChannels({...open,is_open:false,online_closure_mode:"delivery"});
  assert.equal(r.any,false);
  assert.equal(r.mode,"all");
});
test("table only enabled with explicit permission",()=>{
  const r=effectiveChannels({...open,accept_dine_in:false});
  assert.equal(r.table,false);
  assert.equal(r.delivery,true);
});
test("store pickup preference remains respected during delivery closure",()=>{
  const r=effectiveChannels({...open,accept_pickup:false,online_closure_mode:"delivery"});
  assert.equal(r.pickup,false);assert.equal(r.table,true);
});
test("future closure has no early effect",()=>{
  const now=Date.parse("2026-11-12T14:00:00Z");
  const r=effectiveChannels({...open,scheduled_closure_mode:"delivery",scheduled_closure_at:"2026-11-12T15:00:00.000Z"},now);
  assert.equal(r.delivery,true);
  assert.equal(r.scheduledActive,false);
});
test("scheduled delivery closure activates at requested instant even without open dashboard",()=>{
  const now=Date.parse("2026-11-12T15:00:00Z");
  const r=effectiveChannels({...open,scheduled_closure_mode:"delivery",scheduled_closure_at:"2026-11-12T15:00:00.000Z"},now);
  assert.deepEqual([r.delivery,r.pickup,r.table],[false,true,true]);
  assert.equal(r.scheduledActive,true);
});
test("scheduled all closure blocks every online mode",()=>{
  const now=Date.parse("2026-11-12T15:01:00Z");
  const r=effectiveChannels({...open,scheduled_closure_mode:"all",scheduled_closure_at:"2026-11-12T15:00:00.000Z"},now);
  assert.equal(r.any,false);
});
test("expired or blank schedule cannot close business",()=>{
  const r=effectiveChannels({...open,scheduled_closure_mode:"",scheduled_closure_at:"1970-01-01T00:00:00.000Z"});
  assert.equal(r.any,true);
});
test("public slug uses company name without accents",()=>{
  assert.equal(normalizeCompanySlug("Dgustar VG"),"dgustar-vg");
  assert.equal(normalizeCompanySlug("Dgustar"),"dgustar");
  assert.equal(validPublicSlug("dgustar"),true);
});
test("reserved public slug cannot mask admin login",()=>{
  for(const name of ["entrar","login","api","mesa","loja","admin"])assert.equal(validPublicSlug(name),false);
});
test("native self service table orders show in MESAS section, not retirada",()=>{
  const order=normalizeNative({id:"order01",status:"received",fulfillment_type:"table",table_label:"03",customer_name:"Maria",items:[{product_id:"p",name:"Salgado",quantity:2,total:16}]});
  assert.equal(order.type,"table");
  assert.equal(order.table,"03");
  assert.equal(order.source,"native");
  assert.equal(order.paymentState,"pending");
});
test("completed native table orders appear in served-table history",()=>{
  const row=normalizeNative({id:"x1",status:"completed",fulfillment_type:"table",table_label:"05"});
  assert.equal(statusForColumn(row),"table_completed");
});
test("public routes keep legacy /loja link and expose two new links",()=>{
  const app=fs.readFileSync("src/App.jsx","utf8");
  for(const path of ["/loja/:slug","/:slug","/:slug/mesa"])assert.ok(app.includes('path="'+path+'"'),"route "+path);
});
test("both public endpoints enforce server-side availability",()=>{
  const get=fs.readFileSync("base44/functions/getPublicMenu/entry.ts","utf8");
  const create=fs.readFileSync("base44/functions/createNativeOrder/entry.ts","utf8");
  assert.match(get,/effectiveChannels\(profile\)/);
  assert.match(create,/effectiveChannels\(store\)/);
  assert.match(create,/effectiveChannels\(latest.items\[0\]\)/);
  assert.match(create,/table_label: fulfillmentType==="table"/);
});
test("merchant closure backend checks role and compare-and-set",()=>{
  const src=fs.readFileSync("base44/functions/manageStoreAvailability/entry.ts","utf8");
  assert.match(src,/if\(!await tenantOwnerAuthorized\(base44,user,org\)\)return fail/);
  assert.match(src,/updated_date:expected/);
  assert.match(src,/cancel_schedule/);
});

test("new short link does not overwrite the legacy store slug",()=>{
  const code=fs.readFileSync("src/components/delivery/StorePanel.jsx","utf8");
  assert.match(code,/manageStoreDetails/);
  assert.match(code,/public_slug:shortName/);
});
test("public endpoints find both short public slug and old store slug",()=>{
  for(const name of ["getPublicMenu","createNativeOrder"]){
    const src=fs.readFileSync("base44/functions/"+name+"/entry.ts","utf8");
    assert.match(src,/public_slug:slug/);
    assert.match(src,/StoreProfile.filter\(\{slug\}/);
  }
});
test("online closure checks verified tenant owner membership",()=>{
  const fn=fs.readFileSync("base44/functions/manageStoreAvailability/entry.ts","utf8");
  assert.match(fn,/if\(!await tenantOwnerAuthorized\(base44,user,org\)\)return fail/);
  assert.match(fn,/updated_date:expected/);
});
test("table orders are reachable from PDV without duplicate sale",()=>{
  const screen=fs.readFileSync("src/components/delivery/PosPanel.jsx","utf8");
  const table=fs.readFileSync("src/components/delivery/pos/NativeTableOrders.jsx","utf8");
  assert.match(screen,/<NativeTableOrders/);
  assert.match(table,/NativeOrder\.filter\(/);
  assert.match(table,/manageBoardOrder/);
  assert.doesNotMatch(table,/PosSale\.create/);
});

// EVIDA-7 005-A: all five vendored models must preserve manual full closure.
test("scheduled closure never weakens a manual full closure across channels", async()=>{
 const paths=["../src/components/delivery/store/availabilityModel.mjs",...[
  "createNativeOrder","getPublicMenu","manageStoreDetails","nexWhatsAppCommerce"
 ].map(name=>"../base44/functions/"+name+"/availabilityRules.mjs"),...["createNativeOrder","getPublicMenu","manageStoreDetails"].map(name=>"../standalone/ported/"+name+"/availabilityRules.mjs")];
 const active=Date.parse("2026-11-12T15:00:00Z");
 const expected=(mode,master=true)=>master?[mode==="open",mode!=="all",mode!=="all"]:[false,false,false];
 const issues=[];
 for(const path of paths){
  const {effectiveChannels:channels}=await import(path);
  for(const manual of ["open","delivery","all"]){
   for(const schedule of ["","delivery","all","invalid"]){
    for(const when of [active-1,active,active+1]){
     const scheduled= ["delivery","all"].includes(schedule);
     const inEffect=scheduled&&when>=active;
     const mode=manual==="all"?"all":inEffect?schedule:manual;
     const profile=Object.freeze({...open,online_closure_mode:manual,scheduled_closure_mode:schedule,scheduled_closure_at:new Date(active).toISOString()});
     const r=channels(profile,when);
     if(JSON.stringify([r.mode,r.delivery,r.pickup,r.table,r.any,r.scheduledActive])!==JSON.stringify([mode,...expected(mode),mode!=="all",inEffect]))issues.push({path,manual,schedule,when,result:[r.mode,r.delivery,r.pickup,r.table,r.any,r.scheduledActive]});
     const closed=channels({...profile,is_open:false},when);
     assert.deepEqual([closed.mode,closed.delivery,closed.pickup,closed.table,closed.any],["all",false,false,false,false]);
     const outside=channels({...profile,enforce_opening_hours:true,opening_hours:[]},when);
     assert.equal(outside.any,false);
     const disabled=channels({...profile,accept_delivery:false,accept_pickup:false,accept_dine_in:false},when);
     assert.equal(disabled.any,false);
    }
   }
  }
 }
 // Keep all distributed copies identical, including the currently unused store-details copy.
 const model=fs.readFileSync(new URL(paths[0],import.meta.url));
 for(const p of paths.slice(1))assert.deepEqual(fs.readFileSync(new URL(p,import.meta.url)),model);
 assert.deepEqual(issues,[]);
});

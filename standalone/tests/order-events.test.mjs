import test from "node:test";
import assert from "node:assert/strict";
import {eventsForOrder,simulateWhatsApp,recordOrderEvents} from "../src/order-events.mjs";

test("manual receipt vs automatic acceptance preserve order of events",()=>{
 assert.deepEqual(eventsForOrder("received","delivery",{created:true}),["received"]);
 assert.deepEqual(eventsForOrder("preparing","pickup",{created:true}),["received","accepted"]);
 assert.throws(()=>eventsForOrder("ready","pickup",{created:true}));
});
test("pickup ready never produces a delivery dispatch, delivery ready is distinct",()=>{
 assert.deepEqual(eventsForOrder("ready","pickup"),["ready_for_pickup"]);
 assert.deepEqual(eventsForOrder("ready","delivery"),["ready_for_delivery"]);
 assert.deepEqual(eventsForOrder("out_for_delivery","delivery"),["out_for_delivery"]);
 assert.throws(()=>eventsForOrder("out_for_delivery","pickup"));
 assert.deepEqual(eventsForOrder("completed","pickup"),["picked_up"]);
 assert.deepEqual(eventsForOrder("completed","delivery"),["delivered"]);
});
test("simulated messages only for customer delivery/pickup and supported events",()=>{
 assert.match(simulateWhatsApp("ready_for_pickup","pickup","98900000000").text,/retirada/);
 assert.match(simulateWhatsApp("ready_for_delivery","delivery","5598900000000").text,/em breve/);
 assert.deepEqual(simulateWhatsApp("received","table","98900000000"),{state:"not_applicable",text:null});
 assert.deepEqual(simulateWhatsApp("received","pickup",""),{state:"invalid_contact",text:null});
 assert.deepEqual(simulateWhatsApp("received","pickup","123456789012345"),{state:"invalid_contact",text:null});
 assert.equal(simulateWhatsApp("picked_up","pickup","98900000000").state,"not_applicable");
 assert.equal(simulateWhatsApp("cancelled","delivery","98900000000").state,"simulated");
});
test("events use persisted order, never request phone, and immutable upsert key",async()=>{
 const args=[],c={query:async(sql,values)=>{
  args.push({sql,values});
  return {rows:args.length===1?[{payload:{status:"preparing",fulfillment_type:"pickup",customer_phone:"98900000000"}}]:[]};
 }};
 assert.equal(await recordOrderEvents(c,"org-a","order-a",{created:true}),"simulated_lab");
 assert.deepEqual(args[0].values,["org-a","order-a"]);
 assert.deepEqual(args.slice(1).map(x=>x.values),[["org-a","order-a","received","pickup","simulated"],["org-a","order-a","accepted","pickup","simulated"]]);
 assert.ok(args.slice(1).every(x=>x.sql.includes("ON CONFLICT (organization_id,order_id,event_type) DO NOTHING")));
});
test("missing scoped source or failed event insert must propagate to transaction rollback",async()=>{
 await assert.rejects(recordOrderEvents({query:async()=>({rows:[]})},"org-a","foreign"),/source not found/);
 let n=0;
 await assert.rejects(recordOrderEvents({query:async()=>{if(n++)throw Error("database failed");return {rows:[{payload:{status:"ready",fulfillment_type:"pickup",customer_phone:"98900000000"}}]};}},"org-a","order-a"),/database failed/);
 assert.equal(n,2);
});

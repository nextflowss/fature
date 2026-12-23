import test from "node:test";
import assert from "node:assert/strict";
import { normalizeNative, normalizePos, normalizeInsta, localDay, filterBoardOrders, deriveOrderAverages, statusForColumn } from "../src/components/delivery/orders/orderBoardModel.mjs";

const now = new Date("2026-11-12T09:00:00-03:00");
const yesterday = "2026-11-11T23:30:00-03:00";
const nowString = "2026-11-12T08:30:00-03:00";
const native = {
  id:"n1", organization_id:"orgA", status:"received", fulfillment_type:"delivery",
  created_date:nowString, confirmed_at:nowString, customer_name:"Cliente", customer_phone:"98900000000",
  subtotal:10, delivery_fee:5, total:15, items:[{name:"Sanduíche",quantity:1,total:10}],
};
test("normalizes native order and does not infer a paid state from PIX",()=>{
  const row=normalizeNative({...native,payment_method:"PIX"});
  assert.equal(row.status,"received");
  assert.equal(row.paymentState,"pending");
  assert.equal(row.type,"delivery");
  assert.equal(row.total,15);
  assert.equal(row.items[0].name,"Sanduíche");
});
test("legacy external 3 is PRONTO not delivered",()=>{
  const row=normalizeInsta({id:"i1",order_id:"123",status:3,sale_value:25,sold_at:nowString,origin:1});
  assert.equal(row.status,"ready");
  assert.equal(row.paymentState,"unknown");
  assert.equal(row.source,"insta");
});
test("unknown external status is never silently completed",()=>{
  assert.equal(normalizeInsta({id:"i2",order_id:"124",status:99,sale_value:25}).status,"unknown");
});
test("external delivery is inferred only from explicit address or fee",()=>{
  const row=normalizeInsta({id:"i3",order_id:"125",status:1,origin:2,raw_last_payload:{bairro_destinatario:"Centro"}});
  assert.equal(row.type,"delivery");
});
test("pos pending dispatch is received and remains unique",()=>{
  const row=normalizePos({id:"p1",sale_type:"table",table_label:"Mesa 03",status:"open",kitchen_dispatch_pending:true,items:[{name:"Pudim",quantity:2,unit_price:10}],total:20});
  assert.equal(row.status,"received");
  assert.equal(row.type,"table");
  assert.equal(row.key,"pos:p1");
});
test("pos multiple batches have a single aggregate board card",()=>{
  const row=normalizePos({id:"p2",sale_type:"table",status:"open",items:[{name:"Mini salgado",quantity:1}],kitchen_batches:[{status:"completed"},{status:"preparing"}]});
  assert.equal(row.status,"preparing");
});
test("closed table with all batches completed is categorized as served",()=>{
  const row=normalizePos({id:"p3",sale_type:"table",status:"completed",items:[{name:"Doce",quantity:1}],kitchen_batches:[{status:"completed"}]});
  assert.equal(statusForColumn(row),"table_completed");
});
test("normalizes local date with Fortaleza timezone",()=>{
  assert.equal(localDay(new Date("2026-11-12T02:00:00Z")),"2026-11-11");
  assert.equal(localDay(now),"2026-11-12");
});
test("filters today versus yesterday across midnight",()=>{
  const a=normalizeNative(native);
  const b=normalizeNative({...native,id:"n2",created_date:yesterday,confirmed_at:yesterday,customer_name:"Outro"});
  assert.deepEqual(filterBoardOrders([a,b],{period:"today",view:"all",day:now}).map(x=>x.id),["n1"]);
  assert.deepEqual(filterBoardOrders([a,b],{period:"yesterday",view:"all",day:now}).map(x=>x.id),["n2"]);
});
test("filters by client/name and source without cross-source merges",()=>{
  const a=normalizeNative(native);
  const b=normalizeInsta({id:"i1",order_id:"123",status:1,sold_at:nowString,origin:1,customer_name:"Outro"});
  assert.equal(filterBoardOrders([a,b],{source:"native",view:"all",search:"Cliente",period:"all"}).length,1);
  assert.equal(filterBoardOrders([a,b],{source:"insta",view:"all",search:"Cliente",period:"all"}).length,0);
});
test("historical averages only use timestamps actually recorded",()=>{
  const sample=normalizeNative({...native,status:"completed",prep_started_at:"2026-11-12T08:00:00-03:00",ready_at:"2026-11-12T08:17:00-03:00",dispatched_at:"2026-11-12T08:20:00-03:00",completed_at:"2026-11-12T08:36:00-03:00"});
  assert.deepEqual(deriveOrderAverages([sample]),{prep:17,delivery:16});
  assert.deepEqual(deriveOrderAverages([normalizeNative(native)]),{prep:null,delivery:null});
});
test("empty unsubmitted tables are not listed as orders",()=>{
  assert.equal(normalizePos({id:"empty",sale_type:"table",items:[],kitchen_batches:[]}),null);
});

// Missing timestamps are not measurements, including explicit nulls from persisted records.
test("historical averages exclude missing and invalid timestamps without biasing valid orders",()=>{
  const absent=normalizeNative({...native,prep_started_at:null,ready_at:null,dispatched_at:null,completed_at:null});
  const empty=normalizeNative({...native,prep_started_at:"",ready_at:"",dispatched_at:"bad-date",completed_at:null});
  const measured=normalizeNative({...native,status:"completed",prep_started_at:"2026-11-12T08:00:00-03:00",ready_at:"2026-11-12T08:17:00-03:00",dispatched_at:"2026-11-12T08:20:00-03:00",completed_at:"2026-11-12T08:36:00-03:00"});
  assert.deepEqual(deriveOrderAverages([absent,empty]),{prep:null,delivery:null});
  assert.deepEqual(deriveOrderAverages([absent,empty,measured]),{prep:17,delivery:16});
});
test("equal recorded timestamps remain a genuine zero-duration measurement",()=>{
  const timestamp="2026-11-12T08:00:00-03:00";
  assert.deepEqual(deriveOrderAverages([normalizeNative({...native,prep_started_at:timestamp,ready_at:timestamp,dispatched_at:timestamp,completed_at:timestamp})]),{prep:0,delivery:0});
});
test("negative and excessive durations stay excluded, and pickup has no delivery measurement",()=>{
  const start="2026-11-12T08:00:00-03:00",end="2026-11-12T08:17:00-03:00";
  const invalid=normalizeNative({...native,prep_started_at:end,ready_at:start,dispatched_at:start,completed_at:"2026-11-19T08:00:00-03:00"});
  const pickup=normalizeNative({...native,fulfillment_type:"pickup",prep_started_at:start,ready_at:end,dispatched_at:start,completed_at:end});
  assert.deepEqual(deriveOrderAverages([invalid,pickup]),{prep:17,delivery:null});
});

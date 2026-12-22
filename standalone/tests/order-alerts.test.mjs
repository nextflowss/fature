import test from "node:test";
import {createRefreshBatch} from "../../src/components/delivery/performance/refreshBatch.mjs";
import assert from "node:assert/strict";
import {validPreparationMinutes,preparationMinutes,preparationDeadline,preparationProjection,stampPreparationDeadline} from "../src/preparation.mjs";
import {initialAlertState,normalizeAlertState,planOrderAlerts,unreadOrders,markOrdersRead,ALERT_TONES,playAlertTones} from "../web/order-alert-model.mjs";
const start="2026-12-21T12:00:00.000Z",now=Date.parse(start);
const received=(...ids)=>ids.map(event_id=>({event_id:String(event_id),order_id:"order-"+event_id}));
const late=id=>({order_id:id,overdue:true,remaining_ms:-2000});
test("preparation minutes validated, default and independent deadline",()=>{
 assert.equal(preparationMinutes(undefined),30);
 assert.equal(preparationMinutes("10"),30);
 assert.equal(validPreparationMinutes(1),true);
 assert.equal(validPreparationMinutes(240),true);
 for(const n of [0,241,1.5,"10",null,NaN])assert.equal(validPreparationMinutes(n),false);
 assert.equal(preparationDeadline(start,15),"2026-12-21T12:15:00.000Z");
 assert.equal(preparationDeadline(undefined,15),null);
});
test("overdue at exact server deadline, fallback for synthetic old order and no invalid timestamp",()=>{
 const row={order_id:"A",ticket_number:1,fulfillment_type:"pickup",prep_started_at:start,prep_due_at:preparationDeadline(start,10)};
 assert.equal(preparationProjection(row,now+599999).overdue,false);
 assert.equal(preparationProjection(row,now+600000).overdue,true);
 assert.equal(preparationProjection(row,now+600001).remaining_ms,-1);
 assert.equal(preparationProjection({...row,prep_due_at:null},now).remaining_ms,1800000);
 assert.equal(preparationProjection({...row,prep_due_at:"broken"},now),null);
});
test("deadline snapshot is stamped once under tenant transaction and not changed on retry",async()=>{
 const calls=[],order={status:"preparing",prep_started_at:start};
 const db={query:async(sql,values)=>{calls.push({sql,values});if(calls.length===1)return {rows:[{payload:order}]};if(calls.length===2)return {rows:[{minutes:12}]};return {rowCount:1};}};
 await stampPreparationDeadline(db,"org-a","order-a");
 assert.deepEqual(JSON.parse(calls[2].values[0]),{prep_target_minutes:12,prep_due_at:"2026-12-21T12:12:00.000Z"});
 assert.deepEqual(calls[2].values.slice(1),["org-a","order-a"]);
 let n=0;await stampPreparationDeadline({query:async()=>{n++;return {rows:[{payload:{...order,prep_due_at:start}}]};}},"org-a","order-a");assert.equal(n,1);
});
test("first snapshot does not replay history, cursor is numeric and resume deduplicates",()=>{
 const first=planOrderAlerts(initialAlertState(),{received:received(9,8),preparing:[]});
 assert.deepEqual(first.newOrders,[]);assert.equal(first.next.seen,"9");
 const second=planOrderAlerts(first.next,{received:received(11,10,9,8),preparing:[late("A")]});
 assert.deepEqual(second.newOrders.map(e=>e.event_id),["11","10"]);assert.equal(second.next.seen,"11");assert.equal(second.newOverdue.length,1);
 const resumed=planOrderAlerts(normalizeAlertState(JSON.parse(JSON.stringify(second.next))),{received:received(11,10,9),preparing:[late("A")]});
 assert.equal(resumed.newOrders.length,0);assert.equal(resumed.newOverdue.length,0);
 const next=planOrderAlerts(resumed.next,{received:received(11),preparing:[late("A"),late("B")]});
 assert.deepEqual(next.newOverdue.map(x=>x.order_id),["B"]);
});
test("unread central separate from overdue, marking read and preference across reload",()=>{
 const state={...initialAlertState(),seen:"10",sound:true,late:["A"]};
 assert.equal(unreadOrders(received(10,9,8),state.read),3);
 const next=markOrdersRead(state,received(10,9,8));assert.equal(next.read,"10");
 assert.deepEqual(normalizeAlertState(JSON.parse(JSON.stringify(next))),next);
 assert.equal(unreadOrders(received(11,10,9),next.read),1);
 assert.deepEqual(normalizeAlertState({seen:"999999999999999999999",read:"-1",late:[null,"A","A"],sound:"yes"}),{seen:null,read:"0",late:["A"],sound:null});
});
test("bounded distinct acoustic patterns, no playback while audio locked",()=>{
 assert.notDeepEqual(ALERT_TONES.new,ALERT_TONES.overdue);
 for(const pattern of Object.values(ALERT_TONES))assert.ok(Math.max(...pattern.map(([at,,d])=>at+d))<2);
 assert.equal(playAlertTones({state:"suspended"},"new"),false);
 const frequencies=[],stops=[];
 const ctx={state:"running",currentTime:0,destination:{},createOscillator:()=>({frequency:{value:0},connect(){},start(){frequencies.push(this.frequency.value);},stop(at){stops.push(at);}}),createGain:()=>({gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}})};
 assert.equal(playAlertTones(ctx,"new"),true);assert.equal(playAlertTones(ctx,"overdue",1.5),true);
 assert.deepEqual(frequencies,[660,880,1040,880,370,310]);assert.ok(stops.every(x=>x<3));
});

// Browsers require window/globalThis as the native timer receiver. A previously
// captured timer stored as an object method throws Illegal invocation.
test("shared refresh batch calls native timers with the global receiver",()=>{
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout;
 let scheduled=0,cleared=0,callback,ran=0;
 try{
  globalThis.setTimeout=function(fn){assert.equal(this,globalThis);scheduled++;callback=fn;return 17;};
  globalThis.clearTimeout=function(id){assert.equal(this,globalThis);assert.equal(id,17);cleared++;};
  const refresh=createRefreshBatch(()=>ran++);
  refresh.request();refresh.request();assert.equal(scheduled,1);
  callback();assert.equal(ran,1);refresh.request();assert.equal(scheduled,2);
  refresh.dispose();assert.equal(cleared,1);refresh.request();assert.equal(scheduled,2);
 }finally{globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;}
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {performance} from "node:perf_hooks";
import {QueryClient} from "@tanstack/react-query";
import {createRefreshBatch} from "../src/components/delivery/performance/refreshBatch.mjs";
import {filterBoardOrders,localDay,orderTime,orderDateTime,moneyBR,countBoardStatuses,STATUS_META,statusForColumn} from "../src/components/delivery/orders/orderBoardModel.mjs";
function fakeClock(){
  let now=0,id=0;const tasks=new Map();
  return {
    setTimeout(fn,delay){const key=++id;tasks.set(key,{at:now+delay,fn});return key;},
    clearTimeout(key){tasks.delete(key);},
    advanceTo(target){
      for(;;){
        const next=[...tasks.entries()].filter(([,task])=>task.at<=target).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
        if(!next)break;
        const [key,task]=next;tasks.delete(key);now=task.at;task.fn();
      }
      now=target;
    },
    now(){return now;},
  };
}
test("realtime: 50 updates in 500ms coalesce into two bounded refreshes",t=>{
 const clock=fakeClock(),fired=[],batch=createRefreshBatch(()=>fired.push(clock.now()),250,clock);
 for(let i=0;i<50;i++){clock.advanceTo(i*10);batch.request();}
 clock.advanceTo(500);
 assert.deepEqual(fired,[250,500]);
 t.diagnostic("PDV synthetic burst: 50 immediate invalidations -> 2 batched invalidations (96% fewer)");
});
test("realtime: cleanup cancels queued work and never refreshes after leaving the tenant",()=>{
 const clock=fakeClock(),fired=[],a=createRefreshBatch(()=>fired.push("A"),250,clock);
 a.request();clock.advanceTo(100);a.dispose();a.request();
 const b=createRefreshBatch(()=>fired.push("B"),250,clock);b.request();
 clock.advanceTo(350);
 assert.deepEqual(fired,["B"]);
 b.dispose();
});
test("realtime: separate scopes, steady refresh under continuous traffic and quiet final window",()=>{
 const clock=fakeClock(),native=[],pos=[];
 const n=createRefreshBatch(()=>native.push(clock.now()),250,clock);
 const p=createRefreshBatch(()=>pos.push(clock.now()),350,clock);
 for(let i=0;i<100;i++){clock.advanceTo(i*10);n.request();if(i%10===0)p.request();}
 clock.advanceTo(1300);
 assert.deepEqual(native,[250,500,750,1000]);
 assert.deepEqual(pos,[350,750,1150]);
 n.dispose();p.dispose();
});
const fixture=Array.from({length:1000},(_,i)=>({id:"fixture-"+i,time:i%3===0?"2026-11-28T23:59:00-03:00":"2026-11-29T00:01:00-03:00",status:i%5===0?"completed":"ready",type:i%2===0?"table":"delivery",source:i%2===0?"pos":"native",customer:"Fictício",scheduled:i%10===0?"2026-11-30T11:00:00-03:00":""}));
test("board: reference day and formatters reuse produces the identical today list",t=>{
 const day=new Date("2026-11-29T10:00:00-03:00");
 let referenceConstructions=0;
 function referenceDay(value){
   const date=new Date(value);
   referenceConstructions++;
   const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
   const get=key=>parts.find(p=>p.type===key)?.value;
   return [get("year"),get("month"),get("day")].join("-");
 }
 const start=performance.now();
 // Equivalent to the old today branch, including its redundant yesterday computation.
 referenceDay(day);
 const old=fixture.filter(row=>referenceDay(row.time)===referenceDay(day)).sort((a,b)=>String(b.time||"").localeCompare(String(a.time||"")));
 const oldMs=performance.now()-start;
 const nextStart=performance.now();
 const next=filterBoardOrders(fixture,{period:"today",view:"all",day});
 const newMs=performance.now()-nextStart;
 assert.deepEqual(next.map(r=>r.id),old.map(r=>r.id));
 assert.equal(referenceConstructions,2001);
 t.diagnostic("board 1000 synthetic records: baseline "+oldMs.toFixed(2)+" ms; optimized "+newMs.toFixed(2)+" ms; same "+next.length+" rows (timing informational only)");
 // Spy on newly constructed formatters AFTER module initialization.
 const original=Intl.DateTimeFormat;let constructed=0;
 Intl.DateTimeFormat=function(...args){constructed++;return new original(...args);};
 try{
   assert.equal(filterBoardOrders(fixture,{period:"today",day}).length,old.length);
   assert.equal(filterBoardOrders(fixture,{period:"all",day}).length,1000);
   for(const row of fixture.slice(0,5)){orderTime(row.time);orderDateTime(row.time);}
   assert.equal(constructed,0);
 }finally{Intl.DateTimeFormat=original;}
 t.diagnostic("date formatter allocations per 1000-row today filter: 2001 -> 0 after module initialization");
});
test("board: date boundaries, explicit alternate timezone, search, scheduled and status counts are preserved",()=>{
 const day=new Date("2026-11-29T10:00:00-03:00");
 assert.equal(localDay("2026-11-29T02:59:59Z"),"2026-11-28");
 assert.equal(localDay("2026-11-29T03:00:00Z"),"2026-11-29");
 assert.equal(localDay("2026-11-29T02:59:59Z","UTC"),"2026-11-29");
 assert.equal(localDay("bad-date"),"");
 assert.equal(moneyBR(25.5),new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(25.5));
 assert.equal(filterBoardOrders(fixture,{period:"yesterday",day}).length,334);
 assert.equal(filterBoardOrders(fixture,{period:"scheduled",day}).length,100);
 assert.equal(filterBoardOrders(fixture,{period:"all",search:"fictício"}).length,1000);
 const expected=Object.fromEntries(Object.keys(STATUS_META).map(status=>[status,fixture.filter(row=>statusForColumn(row)===status).length]));
 assert.deepEqual(countBoardStatuses(fixture),expected);
});
test("shared profile cache is tenant-scoped, with a single fresh query for repeated consumers",async()=>{
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 let reads=0;
 const load=org=>({queryKey:["store-profile",org],queryFn:async()=>{reads++;return {organization_id:org};},staleTime:60000});
 await client.fetchQuery(load("A"));await client.fetchQuery(load("A"));
 assert.equal(reads,1);
 assert.equal((await client.fetchQuery(load("B"))).organization_id,"B");
 assert.equal(reads,2);
 await client.invalidateQueries({queryKey:["store-profile","A"],refetchType:"none"});
 await client.fetchQuery(load("A"));await client.fetchQuery(load("B"));
 assert.equal(reads,3);client.clear();
});
test("wiring preserves authoritative finance fetch and fallback polling; no finance data on hover",()=>{
 const read=path=>fs.readFileSync(path,"utf8");
 const dash=read("src/pages/Dashboard.jsx");
 assert.match(dash,/const FinancePanel = lazy\(sectionModules\.finance\)/);
 assert.match(dash,/finance:\(\)=>import\("@\/components\/delivery\/FinancePanel"\)/);
 assert.match(dash,/refetchOnMount:"always"/);
 assert.doesNotMatch(dash,/prefetchSectionData/);
 const pos=read("src/components/delivery/PosPanel.jsx");
 assert.match(pos,/queryKey:\["store-profile",selectedOrganization\]/);
 assert.doesNotMatch(pos,/queryKey:\["pos-store",selectedOrganization\]/);
 assert.match(pos,/refetchInterval:15000/);
 const orders=read("src/components/delivery/orders/OrdersBoard.jsx");
 assert.match(orders,/refetchInterval:20000/);
 const tables=read("src/components/delivery/pos/NativeTableOrders.jsx");
 assert.match(tables,/refetchInterval:16000/);
 for(const file of [dash,pos,orders,tables,read("src/components/delivery/PosReportPanel.jsx")]){
   assert.match(file,/createRefreshBatch\(/);assert.match(file,/batch\.dispose\(\)/);
 }
});

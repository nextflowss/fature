import test from "node:test";
import assert from "node:assert/strict";
import {drainWhatsAppInbox} from "../base44/functions/nexWhatsAppCommerce/whatsappInboxWorker.mjs";

function inboxHarness({busy=false,insertDuringWait=false}={}){
 let time=Date.parse("2026-11-18T22:28:00.000Z");
 let reads=0,updates=0,deliveries=0,batches=0;
 const sleeps=[];
 const contact="5598999999999@s.whatsapp.net";
 const scope={organization_id:"tenant-1",contact_key:contact};
 const pending=(id,body,at=time)=>({...scope,id,incoming_id:id,body,
  source_timestamp:at,received_at:new Date(at).toISOString(),
  status:"pending",updated_date:"v1"});
 const records=[pending("m1","retirada")];
 if(busy)records.push({...pending("processing","outra mensagem",time-10000),
  status:"processing"});
 const svc={
  NexWhatsAppInbox:{
   filter:async query=>{
    reads++;
    return records.filter(r=>r.organization_id===query.organization_id&&
     r.contact_key===query.contact_key&&
     (!query.status||(typeof query.status==="string"?r.status===query.status:
      query.status.$in.includes(r.status)))&&
     (!query.last_error||r.last_error===query.last_error));
   },
   updateMany:async(query,operations)=>{
    const row=records.find(r=>r.id===query.id&&r.organization_id===query.organization_id&&
     r.contact_key===query.contact_key&&r.status===query.status&&
     (query.updated_date===undefined||r.updated_date===query.updated_date));
    if(!row)return {updated:0};
    updates++;
    Object.assign(row,operations.$set,{updated_date:"v"+(updates+1)});
    return {updated:1};
   }
  },
  NexWhatsAppTypingState:{filter:async()=>[]}
 };
 const runBatch=async batch=>{
  batches++;
  return {reply:batch.map(m=>m.body).join(" + "),sessionId:"s1"};
 };
 const deliver=async()=>{deliveries++;};
 const sleep=async ms=>{
  sleeps.push(ms);
  time+=ms;
  if(insertDuringWait&&sleeps.length===1)records.push(pending("m2","pix",time));
 };
 return {svc,organizationId:scope.organization_id,contactKey:contact,
  runBatch,deliver,clock:()=>time,sleep,records,sleeps,
  metrics:()=>({reads,updates,deliveries,batches})};
}
test("silencio de 3,2s usa uma espera e nao faz leituras a cada 750ms",async()=>{
 const h=inboxHarness();
 const outcome=await drainWhatsAppInbox(h.svc,h);
 assert.equal(outcome.status,"delivered");
 assert.deepEqual(h.sleeps,[3200]);
 assert.equal(h.metrics().reads,4);
 assert.equal(h.metrics().batches,1);
 assert.equal(h.metrics().deliveries,1);
 assert.equal(h.records[0].status,"processed");
});
test("mensagem nova durante a espera reabre silencio e entra no mesmo lote",async()=>{
 const h=inboxHarness({insertDuringWait:true});
 let received;
 h.runBatch=async batch=>{
  received=batch.map(m=>m.body);
  return {reply:"Continuacao correta",sessionId:"s1"};
 };
 const outcome=await drainWhatsAppInbox(h.svc,h);
 assert.equal(outcome.status,"delivered");
 assert.deepEqual(received,["retirada","pix"]);
 assert.deepEqual(h.sleeps,[3200,3200]);
 assert.equal(h.metrics().reads,5);
 assert.ok(h.records.every(r=>r.status==="processed"));
 assert.equal(h.metrics().deliveries,1);
});
test("outro worker ocupado faz consultas espacadas e preserva pendentes",async()=>{
 const h=inboxHarness({busy:true});
 const outcome=await drainWhatsAppInbox(h.svc,{...h,maxWorkerWaitMs:5200});
 assert.equal(outcome.status,"busy");
 assert.deepEqual(h.sleeps,[2000,2000,1200]);
 assert.equal(h.metrics().reads,5);
 assert.equal(h.metrics().batches,0);
 assert.equal(h.metrics().deliveries,0);
 assert.equal(h.records[0].status,"pending");
});

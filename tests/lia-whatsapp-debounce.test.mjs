import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {requiredQuietWait,orderInboundMessages,recentTyping,shouldSuppressStaleReply} from "../base44/functions/nexWhatsAppCommerce/whatsappInboxModel.mjs";
import {enqueueWhatsApp,noteWhatsAppTyping,drainWhatsAppInbox} from "../base44/functions/nexWhatsAppCommerce/whatsappInboxWorker.mjs";
import {extractVerifiedStreet} from "../base44/functions/nexWhatsAppCommerce/checkoutFacts.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const old=()=>new Date(Date.now()-10000).toISOString();
function fakeEntity(){
 const data=[];let serial=0;
 const match=(row,query)=>Object.entries(query||{}).every(([key,value])=>{
  const actual=row[key];
  if(value&&typeof value==="object"&&!Array.isArray(value)&&value.$in)return value.$in.includes(actual);
  return actual===value;
 });
 return {data,
  filter:async(query,options={})=>data.filter(row=>match(row,query)).slice(0,options.limit||100),
  get:async(id)=>data.find(row=>row.id===id)||null,
  create:async(row)=>{
   const entry={...structuredClone(row),id:"item-"+(++serial),created_date:old(),updated_date:"v"+serial};
   data.push(entry);return {...entry};
  },
  updateMany:async(query,ops)=>{
   const matched=data.filter(row=>match(row,query));
   for(const item of matched){
    Object.assign(item,structuredClone(ops.$set||{}));item.updated_date="v"+(++serial);
   }
   return {updated:matched.length};
  }
 };
}
function svcFactory(){return {NexWhatsAppInbox:fakeEntity(),NexWhatsAppTypingState:fakeEntity()};}
const contact="5598999999999@s.whatsapp.net";
const add=(svc,id,body,at=old(),sourceTimestamp=Date.now())=>svc.NexWhatsAppInbox.create({
 organization_id:"store-A",contact_key:contact,incoming_id:id,body,source_timestamp:sourceTimestamp,
 received_at:at,status:"pending",contact_phone:"5598999999999"
});
test("silêncio de mensagens, pausa e digitação interrompem espera corretamente",()=>{
 const now=Date.now();
 const rows=[{incoming_id:"1",body:"José",received_at:new Date(now-1000).toISOString()}];
 assert.ok(requiredQuietWait(rows,[],now,now)>1000);
 assert.equal(requiredQuietWait(rows,[],now+4500,now),0);
 const composing=[{state:"composing",last_event_at:new Date(now-100).toISOString()}];
 assert.equal(recentTyping(composing,now),true);
 assert.ok(requiredQuietWait([{...rows[0],received_at:new Date(now-4000).toISOString()}],composing,now,now)>0);
 assert.equal(recentTyping([{state:"paused",last_event_at:new Date(now).toISOString()}],now),false);
 assert.equal(requiredQuietWait(rows,composing,now+10000,now),0);
});
test("fila ordena mensagens reais, deduplica reentregas e não mistura contatos",async()=>{
 const svc=svcFactory();
 const first=await enqueueWhatsApp(svc,{organization_id:"store-A",contact_key:contact,incoming_id:"A",body:"José",source_timestamp:12});
 const second=await enqueueWhatsApp(svc,{organization_id:"store-A",contact_key:contact,incoming_id:"A",body:"José",source_timestamp:12});
 const third=await enqueueWhatsApp(svc,{organization_id:"store-B",contact_key:contact,incoming_id:"A",body:"Ana",source_timestamp:12});
 assert.equal(first.duplicate,false);
 assert.equal(second.duplicate,true);
 assert.equal(third.duplicate,false);
 assert.equal(svc.NexWhatsAppInbox.data.length,2);
 const sorted=orderInboundMessages([{incoming_id:"b",body:"Pix",source_timestamp:2,received_at:old()},
  {incoming_id:"a",body:"José",source_timestamp:1,received_at:old()},
  {incoming_id:"a",body:"José",source_timestamp:1,received_at:old()}]);
 assert.deepEqual(sorted.map(r=>r.incoming_id),["a","b"]);
});
test("worker aguarda e responde uma vez após nome e Pix, sem perder histórico",async()=>{
 const svc=svcFactory();await add(svc,"1","José Sousa",old(),100);
 await add(svc,"2","pix",old(),101);
 let calls=0,delivered=[];
 const result=await drainWhatsAppInbox(svc,{organizationId:"store-A",contactKey:contact,
  runBatch:async(batch,id)=>{calls++;assert.equal(id,"2");assert.deepEqual(batch.map(x=>x.body),["José Sousa","pix"]);return {reply:"Revisão correta",sessionId:"s1",stage:"review"};},
  deliver:async(answer,lastId)=>{delivered.push([answer.reply,lastId]);}
 });
 assert.equal(result.status,"delivered");
 assert.equal(calls,1);assert.deepEqual(delivered,[["Revisão correta","2"]]);
 assert.ok(svc.NexWhatsAppInbox.data.every(x=>x.status==="processed"&&x.body===""));
});
test("uma resposta antiga é suprimida e o mesmo worker envia a resposta atual",async()=>{
 const svc=svcFactory();await add(svc,"1","José Sousa");
 let deliveries=0,turns=0,reply="";
 const first=await drainWhatsAppInbox(svc,{organizationId:"store-A",contactKey:contact,
  runBatch:async(batch)=>{
   turns++;
   if(turns===1){await add(svc,"2","pix");return {reply:"Qual pagamento?",sessionId:"s1",createdOrder:false};}
   assert.deepEqual(batch.map(x=>x.body),["pix"]);
   return {reply:"Nome e PIX confirmados",sessionId:"s1",createdOrder:false};
  },
  deliver:async(result)=>{deliveries++;reply=result.reply;}
 });
 assert.equal(first.status,"delivered");
 assert.equal(turns,2);
 assert.equal(deliveries,1);
 assert.equal(reply,"Nome e PIX confirmados");
 assert.ok(svc.NexWhatsAppInbox.data.every(x=>x.status==="processed"));
});
test("presença é só dado de atividade e não altera o pedido",async()=>{
 const svc=svcFactory();
 await noteWhatsAppTyping(svc,{organization_id:"store-A",contact_key:contact,state:"composing"});
 assert.equal(svc.NexWhatsAppTypingState.data.length,1);
 await noteWhatsAppTyping(svc,{organization_id:"store-A",contact_key:contact,state:"paused"});
 assert.equal(svc.NexWhatsAppTypingState.data[0].state,"paused");
});
test("Rua C QD 11 Casa 33 é casa 33 e quadra 11, sem inventar nome",()=>{
 const parsed=extractVerifiedStreet("Rua C, QD 11, Casa 33");
 assert.equal(parsed?.street,"Rua C");
 assert.equal(parsed?.number,"33");
 assert.equal(parsed?.reference,"Quadra 11");
 assert.equal(extractVerifiedStreet("Rua C QD 11 sem casa"),null);
 const ctx={
  store:{organization_id:"store-A",payment_methods:["PIX","Dinheiro"],business_vertical:"food",delivery_fee_mode:"zone"},
  profile:{display_name:"Lia"},products:[{id:"co",name:"Coxinha",price:8,active:true,available:true}],
  categories:[],groups:[],zones:[{id:"z1",name:"Canaã I",fee:5,active:true}]
 };
 const d={...freshDraft(),cart:[{product_id:"co",quantity:1,selections:[]}],
  channel:"delivery",zone_id:"z1",district:"Canaã I",upsell_shown:true};
 const run=(stage,draft,message)=>applyAgentAction({
  previous:{stage,draft},message,plan:{intent:"chat",normalized_utterance:message},ctx,mode:"test"
 });
 const address=run("address",d,"Rua C, QD 11, Casa 33");
 assert.equal(address.draft.number,"33");
 assert.equal(address.draft.reference,"Quadra 11");
 assert.equal(address.stage,"name");
 const pix=run(address.stage,address.draft,"pix");
 assert.equal(pix.draft.payment,"PIX");
 assert.equal(pix.stage,"name");
 const name=run(pix.stage,pix.draft,"José Sousa");
 assert.equal(name.stage,"review");
 assert.match(name.reply,/Quadra 11/);
 assert.match(name.reply,/José Sousa/);
 assert.match(name.reply,/PIX/);
});
test("webhook processa lote após silêncio sem depender de workflow pago",()=>{
 const src=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const start=src.indexOf("async function handleWebhook(");
 const stop=src.indexOf("async function processWhatsAppInbox(",start);
 assert.ok(start>=0&&stop>start);
 const webhook=src.slice(start,stop);
 assert.match(webhook,/if\(conn\.debounce_enabled===false\)/);
 assert.match(webhook,/enqueueWhatsApp\(svc/);
 // Live customers retain the old path until this store opts in during test.
 const safeQueue=webhook.slice(webhook.indexOf(" const queued=await enqueueWhatsApp"));
 assert.doesNotMatch(safeQueue,/runTurn\(/);
 assert.doesNotMatch(safeQueue,/\/send\/text/);
 assert.match(webhook,/const outcome=await processWhatsAppInbox/);
 assert.doesNotMatch(webhook,/invoke_backend_function/);
 assert.equal(fs.existsSync("base44/workflows/Lia - Responder apos silencio.jsonc"),false);
 const defaults=fs.readFileSync("base44/functions/nexWhatsAppCommerce/whatsappInboxModel.mjs","utf8");
 assert.match(defaults,/WHATSAPP_QUIET_MS=3200/);
});

test("debounce and typing are automatic defaults; merchants do not see manual switches",()=>{
 const schema=JSON.parse(fs.readFileSync("base44/entities/NexWhatsAppConnection.jsonc","utf8"));
 assert.equal(schema.properties.debounce_enabled.default,true);
 const main=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 assert.match(main,/if\(conn\.debounce_enabled===false\)/);
 const ui=fs.readFileSync("src/components/delivery/nex/WhatsAppAutomationPanel.jsx","utf8");
 assert.doesNotMatch(ui,/Ativar espera inteligente|Habilitar detecção de digitação/);
 const manager=fs.readFileSync("base44/functions/manageNexWhatsApp/entry.ts","utf8");
 assert.match(manager,/debounceEnabled:conn\?\.debounce_enabled!==false/);
 assert.match(manager,/const webhookReady=verifiedWebhook\(matched\)/);
});

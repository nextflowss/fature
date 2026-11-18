import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
 canonicalBrazilianPhone,orderPhoneVariants,matchesOrderPhone,storeDayStamp,
 customerOrdersToday,customerOrdersSince,isOrderStatusQuestion,isNewOrderRequest,
 lookupCustomerOrders,safeOrderStatus
} from "../base44/functions/nexWhatsAppCommerce/orderLookup.mjs";
import {FOLLOWUP_MINUTES,followupEligibility} from "../base44/functions/nexWhatsAppCommerce/followUpPolicy.mjs";
const read=p=>fs.readFileSync(p,"utf8");
const phone="5598998765432",org="tenant-a";
const now=Date.parse("2026-11-17T16:00:00Z");
const earlier={id:"ORDER-EARLIER",organization_id:org,customer_phone:"98998765432",status:"completed",
 confirmed_at:"2026-11-17T14:00:00Z",source:"native"};
const after={id:"ORDER-NEW",organization_id:org,customer_phone:"559898765432",status:"received",
 confirmed_at:"2026-11-17T15:57:00Z",source:"native"};
const otherTenant={...after,id:"ANOTHER-CUSTOMER",organization_id:"tenant-b"};
const otherPhone={...after,id:"OTHER-NUMBER",customer_phone:"5598991234567"};
const yesterday={...earlier,id:"YESTERDAY",confirmed_at:"2026-11-16T17:00:00Z"};

test("correlaciona pedido do link mesmo quando checkout usa DDI ou nono digito diferente",()=>{
 assert.equal(canonicalBrazilianPhone("98 99876-5432"),phone);
 assert.equal(canonicalBrazilianPhone("55 98 9876-5432"),phone);
 assert.equal(canonicalBrazilianPhone("5598998765432"),phone);
 assert.deepEqual(orderPhoneVariants(phone),[phone,"559898765432","98998765432","9898765432"]);
 assert.equal(matchesOrderPhone(phone,earlier.customer_phone),true);
 assert.equal(matchesOrderPhone(phone,otherPhone.customer_phone),false);
 assert.equal(canonicalBrazilianPhone(""),"");
 assert.deepEqual(orderPhoneVariants("12"),[]);
 assert.equal(canonicalBrazilianPhone(""),"");
 // DDD 55 is valid even when the local number starts with country-code digits.
 assert.equal(canonicalBrazilianPhone("55 99999-8888"),"5555999998888");
});

test("consulta no NativeOrder exige a mesma loja e telefones exatos, sem buscar dados de outros clientes",async()=>{
 const records=[earlier,after,otherTenant,otherPhone,yesterday];
 let calls=0;
 const mock={filter:async(query,options)=>{
  calls++;
  assert.deepEqual(query,{organization_id:org,customer_phone:{$in:orderPhoneVariants(phone)}});
  assert.equal(options.sort,"-created_date");
  return {items:records.filter(o=>o.organization_id===query.organization_id&&
    query.customer_phone.$in.includes(o.customer_phone))};
 }};
 const out=await lookupCustomerOrders(mock,{organizationId:org,phone});
 assert.equal(calls,1);
 assert.equal(out.verified,true);
 assert.deepEqual(out.orders.map(x=>x.id),["ORDER-EARLIER","ORDER-NEW","YESTERDAY"]);
 const since=customerOrdersSince(out.orders,phone,"2026-11-17T15:55:00Z",now);
 assert.deepEqual(since.map(x=>x.id),["ORDER-NEW"]);
 const today=customerOrdersToday(out.orders,phone,now);
 assert.deepEqual(today.map(x=>x.id),["ORDER-NEW","ORDER-EARLIER"]);
});

test("pedido anterior no mesmo dia NAO bloqueia uma nova tentativa posterior",()=>{
 const linkAt="2026-11-17T15:55:00Z";
 assert.equal(customerOrdersSince([earlier],phone,linkAt,now).length,0);
 assert.equal(customerOrdersSince([earlier,after],phone,linkAt,now).length,1);
 assert.equal(customerOrdersSince([otherPhone],phone,linkAt,now).length,0);
 assert.equal(storeDayStamp(Date.parse("2026-11-18T01:30:00Z")),"2026-11-17");
 assert.equal(customerOrdersToday([earlier,yesterday],phone,now).length,1);
});

test("falha na consulta de pedido interrompe o lembrete; nao pode interpretar resultado ausente como carrinho abandonado",async()=>{
 assert.deepEqual((await lookupCustomerOrders({filter:async()=>({items:[]})},{organizationId:org,phone:""})).verified,false);
 await assert.rejects(()=>lookupCustomerOrders({filter:async()=>null},{organizationId:org,phone}),/ORDERS_QUERY_INVALID/);
 await assert.rejects(()=>lookupCustomerOrders({filter:async()=>{throw Error("database down");}},{organizationId:org,phone}),/database down/);
 const full=await lookupCustomerOrders({filter:async()=>({items:Array(100).fill(earlier)})},{organizationId:org,phone});
 assert.equal(full.verified,false);
 assert.equal(full.reason,"RESULT_LIMIT");
});

test("Lia identifica status de pedido, mas diferencia consulta de novo pedido e envio do link",()=>{
 for(const text of ["Já fiz meu pedido pelo link, deu certo?","Meu pedido foi registrado?","Onde está meu pedido?","Fiz pedido pelo link"]){
  assert.equal(isOrderStatusQuestion(text),true,text);
 }
 for(const text of ["Quero pedir pelo link","Quero fazer outro pedido","Me manda o cardápio","Quero um novo pedido","Tem coxinha hoje?","Quero adicionar uma coxinha ao meu pedido","Gostaria de acrescentar suco no meu pedido"]){
  assert.equal(isOrderStatusQuestion(text),false,text);
 }
 for(const text of ["Quero fazer outro pedido","Quero outro pedido","Quero um novo pedido","Pedir novamente"]){
  assert.equal(isNewOrderRequest(text),true,text);
 }
 assert.equal(isNewOrderRequest("Meu pedido foi registrado?"),false);
 assert.equal(safeOrderStatus({status:"preparing"}),"aceito e em preparação");
 assert.equal(safeOrderStatus({status:"received"}),"recebido pela loja, aguardando aceite");
 assert.equal(safeOrderStatus({status:"cancelled"}),"cancelado");
});

test("gatilho e regra de cinco minutos exigem mensagem entregue, data do link e telefone identificado",()=>{
 assert.equal(FOLLOWUP_MINUTES,5);
 const session={status:"open",channel:"whatsapp",stage:"product",contact_phone:phone,
  last_incoming_id:"msg-123",last_sent_incoming_id:"msg-123",
  last_message_at:"2026-11-17T15:54:50Z",last_sent_at:"2026-11-17T15:54:55Z",
  draft:{menu_link_shared:true,menu_link_intent_at:"2026-11-17T15:54:51Z",cart:[]}};
 const connection={status:"connected",automation_mode:"test"};
 const profile={rules:[{id:"nex_link_followup",active:true}]};
 const store={business_timezone:"America/Fortaleza",is_open:true};
 const args={session,connection,profile,store,expectedIncomingId:"msg-123"};
 assert.equal(followupEligibility({...args,now:Date.parse("2026-11-17T15:59:51Z")}).eligible,true);
 assert.equal(followupEligibility({...args,now:Date.parse("2026-11-17T15:59:49Z")}).reason,"TOO_EARLY");
 assert.equal(followupEligibility({...args,session:{...session,contact_phone:""},now}).reason,"PHONE_UNAVAILABLE");
 assert.equal(followupEligibility({...args,session:{...session,draft:{menu_link_shared:true,cart:[]}},now}).reason,"LINK_INTENT_UNKNOWN");
 assert.equal(followupEligibility({...args,session:{...session,last_incoming_id:"new"},now}).reason,"NEWER_CUSTOMER_MESSAGE");
});

test("codigo consulta pedido antes de travar lembrete e consulta novamente antes do envio",()=>{
 const functionCode=read("base44/functions/nexWhatsAppCommerce/entry.ts");
 const start=functionCode.indexOf("async function handleFollowUp");
 const body=functionCode.slice(start,functionCode.indexOf("export default async function",start));
 assert.match(body,/lookupCustomerOrders\(svc\.NativeOrder,\{organizationId:org,phone\}\)/);
 assert.match(body,/customerOrdersSince\(firstLookup\.orders,phone,session\.draft\?\.menu_link_intent_at\)/);
 assert.match(body,/customerOrdersSince\(secondLookup\.orders,phone,session\.draft\?\.menu_link_intent_at\)/);
 const first=body.indexOf("const firstLookup="),claim=body.indexOf("const claimed="),
  second=body.indexOf("const secondLookup="),send=body.indexOf('await providerJson(fetch,cfg.baseUrl,"/send/text"');
 assert.ok(first>=0&&claim>first&&second>claim&&send>second);
 assert.match(functionCode,/contact_phone:canonicalBrazilianPhone\(customerPhone\)/);
 assert.match(functionCode,/menu_link_intent_at:new Date\(\)\.toISOString\(\)/);
 assert.match(functionCode,/await runAgentTurn\(/);
 const runtime=read("base44/functions/nexWhatsAppCommerce/agentRuntime.mjs");
 assert.match(runtime,/intent==="new_order"/);
 assert.match(runtime,/intent==="order_status"/);
 assert.match(functionCode,/customerOrdersToday\(found\.orders,phone/);
 const workflow=JSON.parse(read("base44/workflows/Lia - Ajuda apos cardapio.jsonc"));
 assert.equal(workflow.definition.do[0].wait_for_customer.wait,"PT5M");
 const manager=read("base44/functions/manageNex/entry.ts");
 const ui=read("src/components/delivery/nex/NexPanel.jsx");
 assert.match(ui,/após 5 minutos/);
 assert.match(manager,/depois de 5 minutos/);
});

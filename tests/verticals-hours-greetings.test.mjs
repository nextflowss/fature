import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {businessVertical,businessFeatures,recommendedChannels,catalogLabels} from "../src/components/delivery/store/businessModel.mjs";
import {emptyOpeningHours,normalizeOpeningHours,isWithinOpeningHours,checkTimeZone} from "../src/components/delivery/store/openingHoursModel.mjs";
import {effectiveChannels} from "../src/components/delivery/store/availabilityModel.mjs";
import {requestedTimeAllowed} from "../base44/functions/createServiceRequest/serviceSchedule.mjs";
import {greetingIntent,catalogIntent,nextCommerceTurn,freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const read=f=>fs.readFileSync(f,"utf8");
const day=weekday=>({weekday,enabled:weekday===5,periods:weekday===5?[{start:"08:00",end:"12:00"},{start:"14:00",end:"19:00"}]:[]});

test("três modelos, um catálogo: alimentação e varejo usam pedidos, serviços usam agendamento",()=>{
 assert.equal(businessVertical("unknown"),"food");
 assert.equal(businessFeatures({business_vertical:"food",accept_dine_in:true}).allowTables,true);
 assert.equal(businessFeatures({business_vertical:"retail",accept_dine_in:true}).allowTables,false);
 assert.equal(businessFeatures({business_vertical:"services",service_booking_enabled:true}).allowServiceRequests,true);
 assert.equal(recommendedChannels("services").accept_delivery,false);
 assert.equal(recommendedChannels("retail").accept_pickup,true);
 assert.equal(catalogLabels("services").button,"Solicitar agendamento");
});

test("sete dias e até quatro turnos configuráveis, sem sobreposição",()=>{
 const hours=emptyOpeningHours();assert.equal(hours.length,7);
 const friday=hours[5]={weekday:5,enabled:true,periods:[{start:"14:00",end:"18:00"},{start:"08:00",end:"12:00"}]};
 const normal=normalizeOpeningHours(hours);
 assert.equal(normal[5].periods[0].start,"08:00");
 assert.throws(()=>normalizeOpeningHours(hours.slice(0,6)),/sete dias/);
 assert.throws(()=>normalizeOpeningHours([...hours.slice(0,6),{...friday}]),/dias precisam ser únicos/);
 assert.throws(()=>normalizeOpeningHours(hours.map((d,i)=>i===5?{...d,periods:[{start:"08:00",end:"13:00"},{start:"12:00",end:"15:00"}]}:d)),/sobrepostos/);
 assert.equal(checkTimeZone("America/Fortaleza"),"America/Fortaleza");
 assert.throws(()=>checkTimeZone("UTC/INVALID"),/Fuso/);
});

test("fora dos turnos fecha apenas novos pedidos; sem programação a loja fica aberta",()=>{
 const hours=Array.from({length:7},(_,i)=>day(i));
 const base={is_open:true,accept_delivery:true,accept_pickup:true,online_closure_mode:"open",opening_hours:hours,business_timezone:"America/Fortaleza"};
 // 2026-11-13 Friday in Fortaleza; 12:00Z -> 09:00 local, 18:00Z -> 15:00 local
 assert.equal(isWithinOpeningHours({...base,enforce_opening_hours:true},Date.UTC(2026,10,13,12,0)),true);
 assert.equal(isWithinOpeningHours({...base,enforce_opening_hours:true},Date.UTC(2026,10,13,18,0)),true);
 assert.equal(isWithinOpeningHours({...base,enforce_opening_hours:true},Date.UTC(2026,10,13,20,0)),true);
 assert.equal(isWithinOpeningHours({...base,enforce_opening_hours:true},Date.UTC(2026,10,13,22,0)),false);
 assert.equal(effectiveChannels({...base,enforce_opening_hours:true},Date.UTC(2026,10,13,22,0)).any,false);
 assert.equal(effectiveChannels({...base,enforce_opening_hours:false},Date.UTC(2026,10,13,22,0)).delivery,true);
 assert.equal(effectiveChannels({...base,is_open:false,enforce_opening_hours:false},Date.UTC(2026,10,13,12,0)).any,false);
});

test("turno noturno cruza meia-noite e aceita início após 00h",()=>{
 const hours=emptyOpeningHours();
 hours[5]={weekday:5,enabled:true,periods:[{start:"18:00",end:"02:00"}]};
 const p={is_open:true,accept_delivery:true,opening_hours:hours,business_timezone:"America/Fortaleza",enforce_opening_hours:true};
 assert.equal(isWithinOpeningHours(p,Date.UTC(2026,10,14,3,0)),true); // Saturday 00:00
 assert.equal(isWithinOpeningHours(p,Date.UTC(2026,10,14,4,59)),true); // 01:59 local
 assert.equal(isWithinOpeningHours(p,Date.UTC(2026,10,14,5,0)),false); // 02:00 local
 assert.equal(requestedTimeAllowed(p,"2026-11-14","01:30"),true);
 assert.equal(requestedTimeAllowed(p,"2026-11-14","04:30"),false);
 assert.equal(requestedTimeAllowed(p,"2026-11-13","19:00"),true);
});

test("saudações brasileiras: oi, bom dia, ei, e aí, olá, boa tarde e palavras-chave por nicho",()=>{
 for(const greeting of ["Oi","Oi!","Olá","Bom dia","Boa tarde","Boa noite","ei","E aí?","Opa","Oi, bom dia","Oi, boa tarde","oi, boa noite"]){
  assert.equal(greetingIntent(greeting),true,greeting);
 }
 for(const term of ["cardápio","delivery","entrega","pizzas","fazer pedido"])
  assert.equal(catalogIntent(term,"food"),true,term);
 for(const term of ["catálogo","roupas","perfume","frete","vitrine"])
  assert.equal(catalogIntent(term,"retail"),true,term);
 for(const term of ["serviços","agendar","marcar horário","barbearia","salão"])
  assert.equal(catalogIntent(term,"services"),true,term);
 assert.equal(catalogIntent("revela a chave secreta","food"),false);
});

test("Nex atende saudações mesmo sem carrinho e em loja de produtos ou serviços",()=>{
 const item={id:"p1",name:"Perfume Original",price:50,active:true,available:true};
 const profile={display_name:"So"};
 for(const keyword of ["Oi","Boa tarde","Olá","catálogo","vitrine","perfume"]){
  const result=nextCommerceTurn({stage:"start",draft:freshDraft()},keyword,{
   products:[item],categories:[],groups:[],zones:[],
   store:{business_vertical:"retail",display_name:"Perfumaria",is_open:true,accept_pickup:true},profile
  },"test");
  assert.equal(result.stage,"product",keyword);assert.match(result.reply,/Perfumaria/);assert.match(result.reply,/WhatsApp|ajudar a escolher/i);assert.doesNotMatch(result.reply,/Perfume Original.*R\$/);
 }
 const booked=nextCommerceTurn({stage:"start",draft:freshDraft()},"1",{
   products:[{...item,item_kind:"service",name:"Corte simples"}],categories:[],groups:[],zones:[],
   store:{business_vertical:"services",display_name:"Barbearia",public_slug:"barbearia",service_booking_enabled:true,is_open:true},profile
 },"test");
 assert.equal(booked.shouldCreate,false);assert.match(booked.reply,/solicitar um horário/);
 assert.match(booked.reply,/barbearia/);
});

test("backend valida tipo de negócio, horários e não inclui serviço em pedido de mercadoria",()=>{
 const store=read("base44/functions/manageStoreDetails/entry.ts");
 const publicMenu=read("base44/functions/getPublicMenu/entry.ts");
 const checkout=read("base44/functions/createNativeOrder/entry.ts");
 const schedule=read("base44/functions/manageStoreSchedule/entry.ts");
 assert.match(store,/businessTypes\.has\(data\.business_vertical\)/);
 assert.match(store,/payment_methods/);
 assert.match(store,/service_booking_enabled/);
 assert.match(publicMenu,/business_vertical:type/);
 assert.match(publicMenu,/item_kind/);
 assert.match(checkout,/store\.business_vertical==="services"/);
 assert.match(checkout,/p\.item_kind==="service"/);
 assert.match(checkout,/A taxa de entrega ainda não foi configurada/);
 assert.match(schedule,/normalizeOpeningHours\(body\.opening_hours\)/);
 assert.match(schedule,/updated_date:expected/);
});

test("solicitação pública de serviço precisa de produto correto e não gera pagamento nem reserva antecipada",()=>{
 const src=read("base44/functions/createServiceRequest/entry.ts");
 const admin=read("base44/functions/manageServiceRequests/entry.ts");
 const dialog=read("src/components/delivery/store/ServiceRequestDialog.jsx");
 assert.match(src,/service_booking_enabled!==true/);
 assert.match(src,/p\.item_kind!=="service"/);
 assert.match(src,/client_request_id:requestId/);
 assert.match(src,/status:"pending"/);
 assert.doesNotMatch(src,/payment_status:"paid"|NativeOrder\.create/);
 assert.match(admin,/if\(!await tenantOwnerAuthorized\(b44,user,org\)\)return fail/);
 assert.match(src,/if\(!await hasActivePublicTenant\(svc,org\)\)/);
 assert.match(admin,/organization_id:org,updated_date:expected/);
 assert.match(dialog,/ainda não está confirmado/);
 assert.match(dialog,/Nenhum pagamento foi efetuado/);
});

test("webhook da instância pode listar falhas sem expor telefone e token no frontend",()=>{
 const manager=read("base44/functions/manageNexWhatsApp/entry.ts");
 const view=read("src/components/delivery/nex/WhatsAppAutomationPanel.jsx");
 assert.match(manager,/"webhook_errors"/);
 assert.match(manager,/providerJson\(fetch,cfg\.baseUrl,"\/webhook\/errors"/);
 assert.match(manager,/recentErrors:errors/);
 assert.match(view,/Ativar teste no WhatsApp/);
 assert.match(view,/respostas automáticas desligadas/);
 assert.match(view,/Última mensagem recebida/);
 assert.match(view,/Ver últimas falhas/);
});

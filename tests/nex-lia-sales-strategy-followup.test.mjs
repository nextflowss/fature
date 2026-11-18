import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {storeMenuUrl,storeWelcome,storeSalesBrief,politeFollowUp} from "../base44/functions/nexWhatsAppCommerce/salesStrategy.mjs";
import {followupEligibility,isFollowupEnabled} from "../base44/functions/nexWhatsAppCommerce/followUpPolicy.mjs";
import {freshDraft,nextCommerceTurn,presentReview} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const products=[
 {id:"a",name:"Coxinha",price:8,category_id:"salgados",available:true,active:true},
 {id:"b",name:"Sucos Naturais",price:8,category_id:"bebidas",available:true,active:true,featured:true,description:"Sabores variados"},
 {id:"c",name:"Pudim",price:10,category_id:"doces",available:true,active:true},
 {id:"d",name:"Indisponível",price:3,category_id:"doces",available:false,active:true,featured:true}
];
const store={organization_id:"tenant-a",display_name:"Dgustar VG",public_slug:"dgustar",business_vertical:"food",
 is_open:true,business_timezone:"America/Fortaleza",payment_methods:["PIX"],accept_delivery:true,accept_pickup:true};
const categories=[{id:"salgados",name:"Salgados",active:true},{id:"bebidas",name:"Bebidas",active:true},{id:"doces",name:"Doces",active:true}];
const profile={display_name:"Lia",tone:"professional",use_emojis:true,short_replies:true};
const base=()=>({store,products,categories,groups:[],zones:[],profile});

test("Lia prioriza o link público e oferece atendimento na conversa sem um menu robótico",()=>{
 const message=storeWelcome(base());
 assert.ok(message.startsWith("Olá!"));
  assert.match(message,/👉 \*Veja nosso cardápio:/);
 assert.match(message,/https:\/\/next-delivery\.base44\.app\/dgustar/);
  assert.match(message,/montar seu pedido.*WhatsApp/i);
  assert.match(message,/prefere que eu te indique algo gostoso/i);
  assert.doesNotMatch(message,/Algumas opções para você conhecer|\n• /i);
  assert.match(message,/\n\n👉 /);
 assert.doesNotMatch(message,/1\. Coxinha|Responda 1|\*1\* Bebida/);
 assert.ok(message.indexOf("next-delivery.base44.app")<message.indexOf("Se preferir"));
 assert.equal(storeMenuUrl({slug:"../../evil"}),"");
});

test("brief comercial acompanha o catálogo sem inventar clientes ou produtos",()=>{
 const brief=storeSalesBrief(base());
 assert.equal(brief.vertical,"food");
 assert.match(brief.intent,/escolher|prátic/i);
 assert.ok(brief.categories.includes("Bebidas"));
 assert.deepEqual(brief.featured.map(x=>x.name),["Sucos Naturais"]);
 assert.ok(!brief.featured.some(x=>x.name==="Indisponível"));
 assert.equal(brief.menuUrl,"https://next-delivery.base44.app/dgustar");
});

test("início marca que o cardápio foi enviado, guarda opt-out e nunca lança pedido por oi",()=>{
 const first=nextCommerceTurn({stage:"start",draft:freshDraft()},"Oi",base(),"test");
 assert.equal(first.stage,"product");
 assert.equal(first.draft.menu_link_shared,true);
 assert.equal(first.shouldCreate,false);
 assert.match(first.reply,/https:\/\/next-delivery\.base44\.app\/dgustar/);
 const no=nextCommerceTurn({stage:"product",draft:first.draft},"não me chame",base(),"test");
 assert.equal(no.draft.followup_opt_out,true);
 assert.equal(no.draft.menu_link_shared,false);
 assert.match(no.reply,/Não enviarei lembretes/);
});

const now=Date.UTC(2026,10,17,16,0,0);
const timeAgo=minutes=>new Date(now-minutes*60000).toISOString();
const waiting=()=>({
 session:{id:"sid-a",organization_id:"tenant-a",channel:"whatsapp",status:"open",stage:"product",
  last_incoming_id:"inbound-a",last_sent_incoming_id:"inbound-a",last_message_at:timeAgo(16),
  last_sent_at:timeAgo(5),contact_phone:"5598987654321",draft:{menu_link_shared:true,menu_link_intent_at:timeAgo(18),cart:[]}},
 connection:{status:"connected",automation_mode:"live"},
 profile:{rules:[{id:"nex_link_followup",active:true}]},
 store,expectedIncomingId:"inbound-a",now
});
test("retomada é única, após 5 minutos e só com opt-in, sem pedido iniciado",()=>{
 const ok=waiting();assert.equal(isFollowupEnabled(ok.profile),true);
 assert.deepEqual(followupEligibility(ok),{eligible:true,reason:"READY"});
 const variants=[
  [{profile:{rules:[]}},"STORE_OPT_IN_REQUIRED"],
  [{session:{...ok.session,draft:{...ok.session.draft,cart:[{product_id:"a"}]}}},"PURCHASE_ALREADY_STARTED"],
  [{session:{...ok.session,draft:{...ok.session.draft,followup_sent_for:"inbound-a"}}},"FOLLOWUP_NOT_APPLICABLE"],
  [{session:{...ok.session,draft:{...ok.session.draft,followup_opt_out:true}}},"FOLLOWUP_NOT_APPLICABLE"],
  [{expectedIncomingId:"inbound-b"},"NEWER_CUSTOMER_MESSAGE"],
  [{session:{...ok.session,last_message_at:timeAgo(4.5)}},"TOO_EARLY"],
  [{session:{...ok.session,last_message_at:timeAgo(25*60)}},"OUTSIDE_CUSTOMER_WINDOW"],
  [{connection:{status:"connected",automation_mode:"off"}},"AUTOMATION_OFF"],
  [{store:{...store,is_open:false}},"STORE_CLOSED"]
 ];
 for(const [changes,reason] of variants){
  const state={...ok,...changes};
  assert.equal(followupEligibility(state).reason,reason);
 }
});
test("horário local e janela de 24 horas impedem abordagens inconvenientes",()=>{
 const late=Date.UTC(2026,10,18,1,0); // 22:00 in Fortaleza
 const vars=waiting();
 vars.now=late;vars.session.last_message_at=new Date(late-16*60000).toISOString();
 vars.session.last_sent_at=new Date(late-5*60000).toISOString();
 assert.equal(followupEligibility(vars).reason,"OUTSIDE_BUSINESS_HOURS");
 assert.match(politeFollowUp({store}),/Conseguiu finalizar sua escolha pelo link do nosso cardápio/);
 assert.match(politeFollowUp({store}),/montar seu pedido.*WhatsApp/);
 assert.match(politeFollowUp({store}),/next-delivery\.base44\.app/);
});
test("workflow validado usa wait durável e função protegida, sem envio em massa",()=>{
 const workflow=JSON.parse(fs.readFileSync("base44/workflows/Lia - Ajuda apos cardapio.jsonc","utf8"));
 assert.equal(workflow.trigger.config.trigger_type,"entity");
 assert.equal(workflow.trigger.config.entity_name,"NexCommerceSession");
 assert.match(workflow.trigger.condition,/stage == "product"/);
 assert.equal(workflow.definition.do[0].wait_for_customer.wait,"PT5M");
 assert.equal(workflow.definition.do[1].offer_help.with.function_name,"nexWhatsAppCommerce");
 const handler=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 assert.match(handler,/if\(user\.role!=="admin"\)return error\("FORBIDDEN",403\)/);
 assert.match(handler,/followupEligibility\(/);
 assert.match(handler,/customerOrdersSince\(/);
 assert.match(handler,/lookupCustomerOrders\(/);
 assert.match(handler,/followup_sent_for:expected/);
 assert.match(handler,/SESSION_CHANGED/);
 assert.match(handler,/if\(conn\.automation_mode==="test"&&!matchesTestPhone/);
 const manager=fs.readFileSync("base44/functions/manageNex/entry.ts","utf8");
 assert.match(manager,/action==="set_followup"/);
 assert.match(manager,/ownerAuthorized\(/);
 const ui=fs.readFileSync("src/components/delivery/nex/NexPanel.jsx","utf8");
 assert.match(ui,/Retomar quem abriu o cardápio/);
});
test("resumo da comanda tem formatação de WhatsApp, itens e total reais",()=>{
 const ctx=base();
 const draft={...freshDraft(),cart:[{product_id:"a",quantity:1,selections:[]}],
  name:"Cliente Teste",channel:"pickup",payment:"PIX"};
 const txt=presentReview(draft,ctx);
 assert.match(txt,/🧾 \*Confira seu pedido\*/);
 assert.match(txt,/\*1x Coxinha\* · R\$\s?8,00/);
 assert.match(txt,/\*Total: R\$\s?8,00\*/);
 assert.match(txt,/\*CONFIRMAR\*/);
 assert.doesNotMatch(txt,/responda 1|escolha 1/i);
});

test("retomada respeita horário da própria loja além da janela geral",()=>{
 const scheduled={...waiting()};
 const hours=Array.from({length:7},(_,weekday)=>({weekday,enabled:true,periods:[{start:"09:00",end:"11:00"}]}));
 const localClosed={...store,enforce_opening_hours:true,opening_hours:hours};
 assert.equal(followupEligibility({...scheduled,store:localClosed}).reason,"STORE_CLOSED");
 const longHours=Array.from({length:7},(_,weekday)=>({weekday,enabled:true,periods:[{start:"09:00",end:"19:30"}]}));
 const localOpen={...store,enforce_opening_hours:true,opening_hours:longHours};
 assert.equal(followupEligibility({...scheduled,store:localOpen}).reason,"READY");
 assert.equal(followupEligibility({...scheduled,store:{...localOpen,online_closure_mode:"all"}}).reason,"STORE_CLOSED");
  const cartSession={...scheduled.session,stage:"cart",draft:{...scheduled.session.draft,cart:[{product_id:"a"}],menu_link_shared:false}};
  assert.equal(followupEligibility({...scheduled,session:cartSession}).reason,"READY");
  assert.equal(followupEligibility({...scheduled,session:{...cartSession,draft:{...cartSession.draft,followup_opt_out:true}}}).eligible,false);
});

test("texto de retorno não presume que serviços ou varejo sejam restaurantes",()=>{
 const retail={...store,business_vertical:"retail",public_slug:"perfumaria"};
 const service={...store,business_vertical:"services",public_slug:"barbearia"};
 assert.match(politeFollowUp({store:retail}),/catálogo/);
 assert.match(politeFollowUp({store:retail}),/produtos/);
 assert.doesNotMatch(politeFollowUp({store:retail}),/nosso cardápio/);
 assert.match(politeFollowUp({store:service}),/serviços/);
 assert.match(politeFollowUp({store:service}),/solicitar atendimento/);
});

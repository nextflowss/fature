import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {nextCommerceTurn,freshDraft,publicCatalog,activeGroups,parseOptionSelection,paymentOptions,quoteDraft,shouldUseOpenAI} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {callbackFor,webhookKey,matchedWebhook,verifiedWebhook,checkoutReady,webhookConfiguration} from "../base44/functions/manageNexWhatsApp/webhookModel.mjs";
const read=p=>fs.readFileSync(p,"utf8");

const fixture=()=>({
 products:[
  {id:"p1",name:"Combo Fit",price:15,active:true,available:true,sort_order:1},
  {id:"p2",name:"Suco",price:4,featured:true,active:true,available:true,sort_order:2},
  {id:"p3",name:"Bolo de pote",price:20,active:true,available:true,sort_order:3}
 ],
 groups:[{id:"g1",name:"Escolha seu recheio",product_ids:["p1"],active:true,min_select:1,max_select:2,sort_order:1,
   options:[{id:"o1",name:"Queijo",price:2,active:true,sort_order:1},{id:"o2",name:"Molho",price:1,active:true,sort_order:2}]}],
 categories:[],zones:[{id:"z1",name:"Centro",fee:4,active:true,sort_order:1}],
 store:{slug:"loja-demo",public_slug:"dgustar",display_name:"Loja de teste",delivery_fee_mode:"zone",
  payment_methods:["Pix","Dinheiro","Cartão de crédito"],is_open:true,accept_delivery:true,accept_pickup:true,address_city:"Vargem Grande"},
 profile:{display_name:"Lia",short_replies:true,use_emojis:false}
});
function play(lines,ctx=fixture(),mode="test"){
 let session={stage:"start",draft:freshDraft()},res;
 for(const line of lines){
  res=nextCommerceTurn(session,line,ctx,mode);
  session={stage:res.stage,draft:res.draft};
 }
 return res;
}
const messages=["oi","quero 2 Combo Fit","1","finalizar","sim","delivery","Centro","Rua das Flores, 22","Ana Silva","Dinheiro","50","confirmar"];

test("conversa de venda completa mostra produtos e usa complementos na ordem, com upsell",()=>{
 let s={stage:"start",draft:freshDraft()};
 const ctx=fixture(),history=[];
 for(const msg of messages){const result=nextCommerceTurn(s,msg,ctx,"test");history.push(result);s={stage:result.stage,draft:result.draft};}
 assert.equal(history[0].stage,"product");assert.match(history[0].reply,/cardápio|pedido.*WhatsApp/i);assert.doesNotMatch(history[0].reply,/Combo Fit.*R\$/);
 assert.equal(history[1].stage,"complement");assert.match(history[1].reply,/recheio/);
 assert.equal(history[2].stage,"cart");assert.match(history[2].reply,/R\$\s?34,00/);
 assert.equal(history[3].stage,"upsell");assert.match(history[3].reply,/Suco/);
 assert.equal(history[4].draft.cart.length,2);
 assert.equal(history[5].stage,"zone");
 assert.match(history[5].reply,/bairro/i);
 assert.equal(history[6].stage,"address");
 assert.match(history[6].reply,/A taxa fica em \*R\$/);
 assert.match(history[6].reply,/rua e número/);
 assert.equal(history[8].stage,"payment");
 assert.equal(history[9].stage,"change");
 assert.equal(history[10].stage,"review");assert.match(history[10].reply,/R\$\s?42,00/);
 assert.match(history[10].reply,/R\$\s?8,00/);
 assert.equal(history[11].stage,"done");assert.equal(history[11].shouldCreate,false);assert.match(history[11].reply,/simulado/);
});
test("Nex responde consultas de preços, taxas e formas sem adicionar produto ou inventar valores",()=>{
 const ctx=fixture();
 const base={stage:"start",draft:freshDraft()};
 const product=nextCommerceTurn(base,"quanto custa combo fit?",ctx,"test");
 assert.equal(product.stage,"product");assert.equal(product.draft.cart.length,0);
 assert.match(product.reply,/Combo Fit custa/);
 const zone=nextCommerceTurn(base,"qual é a taxa de entrega no Centro?",ctx,"test");
 assert.match(zone.reply,/Centro.*R\$/);
 const pay=nextCommerceTurn(base,"aceita pix?",ctx,"test");
 assert.match(pay.reply,/PIX/);
 const missing=fixture();missing.store.delivery_fee_mode="fixed";missing.store.delivery_fee_default=null;
 const unknown=nextCommerceTurn(base,"quanto é o frete?",missing,"test");
 assert.match(unknown.reply,/precisa ser confirmada/);
 assert.doesNotMatch(unknown.reply,/R\$\s?0,00/);
});
test("OpenAI escolhe ferramentas em todas as mensagens, mas checkout e preços continuam validados",()=>{
 const ctx=fixture(),before=play(messages.slice(0,-1),ctx,"live");
 const final=nextCommerceTurn({stage:before.stage,draft:before.draft},"CONFIRMAR",ctx,"live");
 assert.equal(final.shouldCreate,true);
 assert.equal(shouldUseOpenAI("review",final,"CONFIRMAR"),false); // legacy model remains pure
 const backend=read("base44/functions/nexWhatsAppCommerce/entry.ts");
 const orchestrator=read("base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs");
 const runtime=read("base44/functions/nexWhatsAppCommerce/agentRuntime.mjs");
 const transport=read("base44/functions/nexWhatsAppCommerce/openaiAgentClient.mjs");
  assert.match(backend,/runAgentTurn\(/);
 assert.match(backend,/if\(result.shouldCreate\)/);
 assert.match(backend,/createNativeOrder/);
 assert.doesNotMatch(backend,/if\(shouldUseOpenAI\(stageBefore/);
 assert.match(orchestrator,/requestAgentToolPlan/);
 assert.match(orchestrator,/requestAgentNaturalReply/);
 assert.match(transport,/function_call_output/);
 assert.match(runtime,/explicitlyConfirmed/);
 assert.match(runtime,/AGENT_ACTION_LIMIT/);
});

test("nenhuma venda, baixa ou cobrança é criada em qualquer estágio do teste",()=>{
 const result=play(messages);
 assert.equal(result.shouldCreate,false);
 assert.match(result.reply,/sem venda ou cobrança real/);
});
test("complementos obrigatórios não podem ser ignorados, duplicados, fora do grupo nem acima do máximo",()=>{
 const group=fixture().groups[0];
 assert.match(parseOptionSelection("0",group).error,/Escolha/);
 assert.match(parseOptionSelection("1,1",group).error,/duas vezes/);
 assert.match(parseOptionSelection("1,2,1",group).error,/duas vezes/);
 assert.deepEqual(parseOptionSelection("2,1",group).ids,["o2","o1"]);
 const partial=play(["oi","1","0"]);assert.equal(partial.stage,"complement");
});
test("produtos indisponíveis, pausados e grupos desativados são excluídos do catálogo",()=>{
 const c=fixture();
 c.products.push({id:"x",name:"Indisponível",price:1,active:true,available:false});
 c.products.push({id:"y",name:"Pausado",price:1,active:true,paused_until:"2099-10-10T00:00:00.000Z"});
 c.products.push({id:"z",name:"Só categoria fechada",price:1,category_id:"catclosed",active:true});
 c.categories=[{id:"catclosed",active:false}];
 assert.deepEqual(publicCatalog(c.products,c.categories).map(x=>x.id),["p1","p2","p3"]);
 assert.deepEqual(activeGroups(c.groups,"p2"),[]);
});
test("retirada mantém frete zero e dinheiro calcula troco mínimo, com modalidade validada",()=>{
 const lines=["oi","1","1","finalizar","não","retirada","Ana Silva","Dinheiro","10"];
 const ctx=fixture();
 let result=play(lines,ctx);
 assert.equal(result.stage,"change");assert.match(result.reply,/igual ou maior/);
 result=play([...lines.slice(0,-1),"50"],ctx);
 assert.equal(result.stage,"review");assert.equal(quoteDraft(result.draft,ctx).fee,0);
 assert.equal(quoteDraft(result.draft,ctx).total,17);
 assert.match(result.reply,/R\$\s?33,00/);
});
test("taxa ausente não pode ser inventada, e modo teste ainda conclui com aviso",()=>{
 const ctx=fixture();ctx.store.delivery_fee_mode="fixed";ctx.store.delivery_fee_default=null;ctx.store.payment_methods=[];
 let s={stage:"start",draft:freshDraft()};
 const lines=["oi","1","1","finalizar","não","delivery","Centro","Rua Real, 44","Ana Silva","PIX","confirmar"];
 let before;
 for(const line of lines){
  const result=nextCommerceTurn(s,line,ctx,"test");
  if(result.stage==="review")before=result;
  s={stage:result.stage,draft:result.draft};
 }
 assert.match(before.reply,/a confirmar/);
 assert.equal(before.draft.payment,"PIX");
 assert.equal(s.stage,"done");
 assert.equal(quoteDraft(before.draft,ctx).total,null);
});
test("produção jamais cria pedido antes de CONFIRMAR e revalida preço, estoque, canal e meio de pagamento",()=>{
 const ctx=fixture();
 const before=play(messages.slice(0,-1),ctx,"live");
 assert.equal(before.stage,"review");assert.equal(before.shouldCreate,false);
 const after=nextCommerceTurn({stage:before.stage,draft:before.draft},"CONFIRMAR",ctx,"live");
 assert.equal(after.shouldCreate,true);assert.equal(after.request.slug,"dgustar");
 assert.equal(after.request.items.length,2);
 assert.ok(after.request.client_request_id);
 assert.equal(after.request.payment_method,"Dinheiro");
 const closed=fixture();closed.store.online_closure_mode="all";
 const refusal=nextCommerceTurn({stage:before.stage,draft:before.draft},"confirmar",closed,"live");
 assert.equal(refusal.shouldCreate,false);
});
test("método de pagamento não cadastrado bloqueia produção e simulação avisa",()=>{
 const ctx=fixture();ctx.store.payment_methods=[];
 const before=play(messages.slice(0,-3),ctx,"live");
 assert.equal(before.stage,"payment");
 const reply=nextCommerceTurn({stage:before.stage,draft:before.draft},"PIX",ctx,"live");
 assert.equal(reply.stage,"payment");
 assert.match(reply.reply,/cadastrad/);
 assert.deepEqual(paymentOptions(ctx.store),[]);
});
test("token do webhook é HMAC por empresa/instância e configuração preserva outros destinos",async()=>{
 const secret="a".repeat(32);
 const a={id:"connection-a"},b={id:"connection-b"};
 const urlA=await callbackFor(secret,a,"tenant-a");
 assert.ok(urlA.startsWith("https://next-delivery.base44.app/functions/nexWhatsAppCommerce?org=tenant-a&key="));
 assert.notEqual(await webhookKey(secret,a,"tenant-a"),await webhookKey(secret,b,"tenant-a"));
 assert.notEqual(await webhookKey(secret,a,"tenant-a"),await webhookKey(secret,a,"tenant-b"));
 const current=[{id:"legacy",url:"https://outra-app.com/webhook",enabled:true,events:["messages"]},{id:"own",url:urlA,enabled:true,events:["messages"],addUrlEvents:false,addUrlTypesMessages:false}];
 assert.equal(matchedWebhook(current,urlA).id,"own");
 assert.equal(verifiedWebhook(current[1]),true);
 const config=webhookConfiguration(urlA,current[1]);
 assert.equal(config.action,"update");assert.equal(config.id,"own");
 const additional=webhookConfiguration(urlA);
 assert.equal(additional.action,"add");assert.equal("id" in additional,false);
 assert.ok(config.excludeMessages.includes("wasSentByApi"));
 assert.ok(config.excludeMessages.includes("fromMeYes"));
 assert.ok(config.excludeMessages.includes("isGroupYes"));
});
test("produção bloqueada até formas de pagamento e taxa real cadastradas",()=>{
 assert.deepEqual(checkoutReady({payment_methods:[],delivery_fee_default:null,delivery_fee_mode:"fixed",accept_delivery:true}),
  {payments:false,delivery:false,ready:false});
 assert.deepEqual(checkoutReady({payment_methods:["PIX"],delivery_fee_default:0,delivery_fee_mode:"fixed",accept_delivery:true}),
  {payments:true,delivery:true,ready:true});
 assert.equal(checkoutReady({payment_methods:["Dinheiro"],delivery_fee_mode:"zone",has_active_zones:false}).ready,false);
 assert.equal(checkoutReady({payment_methods:["Dinheiro"],delivery_fee_mode:"zone",has_active_zones:true}).ready,true);
 assert.equal(checkoutReady({business_vertical:"services",service_booking_enabled:true,payment_methods:[],delivery_fee_default:null}).ready,true);
 assert.equal(checkoutReady({business_vertical:"services",service_booking_enabled:false,payment_methods:[],delivery_fee_default:null}).ready,false);
});
test("webhook exige segredo + token por instância e bloqueia grupos, self e duplicações",()=>{
 const handler=read("base44/functions/nexWhatsAppCommerce/entry.ts");
 assert.match(handler,/const expected=await webhookKey\(cfg\.encryptionKey,conn,org\)/);
 assert.match(handler,/if\(!equal\(key,expected\)\)/);
 assert.match(handler,/const instanceToken=await decryptToken/);
 assert.match(handler,/if\(!equal\(String\(envelope\?\.token/);
 assert.match(handler,/message\.messageid\|\|message\.id/);
 const inboxWorker=read("base44/functions/nexWhatsAppCommerce/whatsappInboxWorker.mjs");
 assert.match(inboxWorker,/if\(answer\?\.duplicate&&answer\.sent\)/);
 assert.match(inboxWorker,/incoming_id/);
 assert.match(handler,/last_sent_incoming_id:lastId/);
 assert.match(handler,/msg\.fromMe===true\|\|msg\.wasSentByApi===true\|\|msg\.isGroup===true/);
 assert.match(handler,/if\(conn\.automation_mode==="test"&&!matchesTestPhone\(senderPhone,conn\.test_phone\)\)/);
 assert.match(handler,/long\.slice\(5\)===short\.slice\(4\)/);
 assert.match(handler,/last_sent_incoming_id/);
 assert.match(handler,/Math\.abs\(now-ts\)<12\*60\*1000/);
 assert.match(handler,/providerJson\(fetch,cfg\.baseUrl,"\/send\/text"/);
 assert.match(handler,/enqueueWhatsApp\(svc/);
});
test("ativação usa webhook da instância, não altera o global nem liga IA ao parear QR",()=>{
 const manager=read("base44/functions/manageNexWhatsApp/entry.ts");
 assert.match(manager,/if\(op==="webhook_state"\|\|op==="enable_test"\|\|op==="enable_live"\|\|op==="enable_typing"\)/);
 assert.match(manager,/matchedWebhook\(existingList,callback\)/);
 assert.match(manager,/if\(op==="enable_typing"\)/);
 assert.match(manager,/if\(op==="enable_live"\)/);
 assert.match(manager,/if\(op==="disable_auto"\)/);
 assert.match(manager,/providerJson\(fetch,cfg\.baseUrl,"\/webhook"/);
 assert.doesNotMatch(manager,/\/globalwebhook/);
 assert.match(manager,/automation_mode:"test"/);
 assert.match(manager,/automation_mode:"off"/);
 assert.match(manager,/if\(b\.confirm_live!==true\)/);
 const component=read("src/components/delivery/nex/WhatsAppAutomationPanel.jsx");
 assert.match(component,/Ativar teste no WhatsApp/);
 assert.match(component,/Pausar respostas/);
 assert.match(component,/configure|configure/i);
});

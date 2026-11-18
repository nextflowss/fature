import test from "node:test";
import assert from "node:assert/strict";
import {canonicalConversationTurn,wantsMenuLink,preventGenericReplyLoop} from "../base44/functions/nexWhatsAppCommerce/conversationRecovery.mjs";
import {explicitCustomerPreference,observableFeedback,recordDeliveredConversation,loadConversationMemory,formatLearningMemory} from "../base44/functions/nexWhatsAppCommerce/conversationMemory.mjs";
import {nextCommerceTurn,freshDraft,quoteDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
const store={display_name:"Dgustar VG",public_slug:"dgustar",business_vertical:"food",is_open:true,
 accept_delivery:true,accept_pickup:true,delivery_fee_mode:"fixed",delivery_fee_default:5,payment_methods:["PIX"]};
const product={id:"co",name:"Coxinha",price:8,active:true,available:true};
const ctx={store,products:[product],categories:[],groups:[],zones:[],profile:{display_name:"Lia",use_emojis:true}};
const ordered={product_id:"co",quantity:1,selections:[]};
const checkout={...freshDraft(),cart:[ordered],channel:"pickup",name:"Ana",payment:"PIX",request_id:"review-old"};
const memory=()=>({
 conversations:[],messages:[],learning:[],feedback:[],seq:0,
 asyncFilter(field,query,opt={}){
  let list=this[field].filter(r=>Object.entries(query).every(([k,v])=>r[k]===v));
  if(opt.sort){const key=opt.sort.replace(/^-+/,"");list.sort((a,b)=>String(a[key]||"").localeCompare(String(b[key]||""))*(opt.sort.startsWith("-")?-1:1));}
  return list.slice(0,opt.limit||500);
 }
});
function svc(state){
 const make=(collection)=>({
  filter:(query,opts)=>state.asyncFilter(collection,query,opts),
  create:async(data)=>{
   const row={...data,id:"id-"+(++state.seq),created_date:new Date(1771000000000+state.seq*1000).toISOString(),
    updated_date:new Date(1771000000000+state.seq*1000).toISOString()};
   state[collection].push(row);return row;
  },
  updateMany:async(query,patch)=>{
   const found=state[collection].filter(r=>Object.entries(query).every(([k,v])=>r[k]===v));
   for(const row of found){Object.assign(row,patch.$set||{});}
   return {updated:found.length};
  }
 });
 return {NexConversation:make("conversations"),NexConversationMessage:make("messages"),
  NexCommerceLearning:make("learning"),NexAgentFeedback:make("feedback")};
}
test("pedir link no meio da revisão entrega cardápio e preserva todo o checkout",async()=>{
 assert.equal(wantsMenuLink("me manda o link do cardapio"),true);
 const before=JSON.stringify(checkout);
 for(const text of ["me manda o link do cardapio","cardápio","quero ver o cardápio"]){
  const response=canonicalConversationTurn({stage:"review",draft:checkout,message:text,ctx});
  assert.equal(response.stage,"review");
  assert.equal(response.shouldCreate,false);
  assert.match(response.reply,/https:\/\/next-delivery\.base44\.app\/dgustar/);
  assert.equal(JSON.stringify(checkout),before);
 }
 const direct=await runAgentTurn({ctx,previous:{stage:"review",draft:checkout},message:"me manda o link do cardapio",key:"",mode:"test",
  fetchImpl:async()=>{throw Error("No model API for menu link");}});
 assert.equal(direct.engine,"agent_tool");
 assert.match(direct.result.reply,/\/dgustar/);
});
test("Oi durante revisão não apaga carrinho, nem pergunta genericamente",()=>{
 const reply=canonicalConversationTurn({stage:"review",draft:checkout,message:"oi",ctx});
 assert.equal(reply.stage,"review");
 assert.deepEqual(reply.draft.cart,checkout.cart);
 assert.match(reply.reply,/Coxinha/);
 assert.match(reply.reply,/CONFIRMAR/);
 assert.doesNotMatch(reply.reply,/me conta o que voc[eê] procura/i);
});
test("saudação em sabor pendente recupera opções atuais sem reiniciar primeiro item",()=>{
 const withGroup={...ctx,groups:[{id:"sabor",product_ids:["co"],name:"Sabor da Coxinha",active:true,
  min_select:1,max_select:1,options:[{id:"f",name:"Frango c/ Catupiry",price:0,active:true},
  {id:"x",name:"Especial pausado",price:0,active:true,paused_until:"2099-01-01T00:00:00Z"}]}]};
 const draft={...freshDraft(),pending:{product_id:"co",quantity:1,selections:[]},complement_index:0};
 const greeting=canonicalConversationTurn({stage:"complement",draft,message:"oi",ctx:withGroup});
 assert.equal(greeting.stage,"complement");
 assert.equal(greeting.draft.pending.product_id,"co");
 assert.match(greeting.reply,/Sabor de Coxinha/);
 assert.match(greeting.reply,/Frango c\/ Catupiry/);
 assert.doesNotMatch(greeting.reply,/Especial pausado/);
 const newOrder=canonicalConversationTurn({stage:"complement",draft,message:"quero fazer um pedido",ctx:withGroup});
 assert.equal(newOrder.stage,"complement");
 assert.equal(newOrder.draft.confirm_new_order,true);
 assert.equal(newOrder.draft.pending.product_id,"co");
});
test("novo pedido no checkout exige escolha, mas continua e recomeça sem registrar",()=>{
 const ask=canonicalConversationTurn({stage:"review",draft:checkout,message:"quero fazer um pedido",ctx});
 assert.equal(ask.stage,"review");
 assert.equal(ask.draft.confirm_new_order,true);
 assert.deepEqual(ask.draft.cart,checkout.cart);
 const keep=canonicalConversationTurn({stage:"review",draft:ask.draft,message:"continuar",ctx});
 assert.equal(keep.stage,"review");
 assert.match(keep.reply,/CONFIRMAR/);
 const fresh=canonicalConversationTurn({stage:"review",draft:ask.draft,message:"novo",ctx});
 assert.equal(fresh.stage,"product");
 assert.deepEqual(fresh.draft.cart,[]);
 assert.equal(fresh.draft.request_id,"");
 assert.equal(fresh.shouldCreate,false);
 assert.match(fresh.reply,/\/dgustar/);
 assert.deepEqual(checkout.cart,[ordered]);
});
test("loop de resposta genérica é substituído por retomada com memória do pedido",()=>{
 const previous="Claro! 😊 Me conta o que você procura e te ajudo com as opções da loja.";
 const result=preventGenericReplyLoop({step:{stage:"review",draft:checkout,reply:previous,shouldCreate:false},previousReply:previous,ctx});
 assert.match(result.reply,/Coxinha/);
 assert.match(result.reply,/CONFIRMAR/);
 assert.doesNotMatch(result.reply,/Me conta o que você procura/i);
});
test("preferência explicitamente manifestada é memória, não regra de cobrança",()=>{
 assert.deepEqual(explicitCustomerPreference("Não me ofereça adicionais"),{kind:"avoid_upsell",value:"true"});
 assert.deepEqual(explicitCustomerPreference("Geralmente prefiro suco sem leite"),{kind:"juice_preparation",value:"sem_leite"});
 assert.deepEqual(explicitCustomerPreference("Sempre prefiro retirada"),{kind:"preferred_fulfillment",value:"pickup"});
 assert.equal(explicitCustomerPreference("não"),null);
 assert.equal(explicitCustomerPreference("com leite"),null);
 const prefs=formatLearningMemory([
  {kind:"avoid_upsell",value:"true",source:"explicit_customer",active:true},
  {kind:"preferred_fulfillment",value:"pickup",source:"explicit_customer",active:true}]);
 assert.equal(prefs.avoidUpsell,true);
 assert.equal(prefs.preferredFulfillment,"pickup");
 const draft={...freshDraft(),cart:[ordered]};
 const turn=nextCommerceTurn({stage:"cart",draft},"finalizar",
  {...ctx,conversationMemory:{preferences:prefs}},"test");
 assert.equal(turn.stage,"channel");
 assert.equal(turn.draft.channel,""); // History must NEVER choose delivery or pickup
 assert.match(turn.reply,/entrega.*retirada/i);
});
test("feedback observa falhas e não altera regras a partir do cliente",()=>{
 assert.equal(observableFeedback("esqueceu da coxinha?"),"missing_item");
 assert.equal(observableFeedback("Já falei o nome"),"repeated_question");
 assert.equal(observableFeedback("me manda link do cardapio","Posso ajudar com o pedido"),"catalog_link_missed");
 assert.equal(observableFeedback("oi","Claro! Me conta o que você procura","Claro! Me conta o que você procura"),"generic_loop");
 assert.equal(observableFeedback("c/ leite"),null);
});
test("transcrição entregue é permanente, idempotente, redige dados e isola empresa/contato",async()=>{
 const mem=memory(),api=svc(mem),org="tenant-a",contact="5598999990000@s.whatsapp.net";
 const base={organizationId:org,channel:"whatsapp",contactKey:contact,reply:"Claro! Seu cardápio está disponível.",
  outboundId:"wa-2",inbound:[{id:"wa-1",text:"oi"},{id:"wa-2",text:"Não me ofereça adicionais"}],
  previousReply:"",stageBefore:"product",stageAfter:"cart"};
 const first=await recordDeliveredConversation(api,base);
 assert.equal(first.recorded,true);
 assert.equal(mem.conversations.length,1);
 assert.equal(mem.messages.length,3);
 assert.equal(mem.learning.length,1);
 assert.equal(mem.learning[0].value,"true");
 await recordDeliveredConversation(api,base);
 assert.equal(mem.messages.length,3);
 assert.equal(mem.learning.length,1);
 const another=await loadConversationMemory(api,{organizationId:org,channel:"whatsapp",contactKey:contact,message:"adicionais"});
 assert.equal(another.preferences.avoidUpsell,true);
 assert.deepEqual(another.recent.map(r=>r.role),["user","user","assistant"]);
 assert.equal(another.countLoaded,3);
 const different=await loadConversationMemory(api,{organizationId:"tenant-b",channel:"whatsapp",contactKey:contact});
 assert.deepEqual(different.preferences,{});
 assert.deepEqual(different.recent,[]);
 const otherPerson=await loadConversationMemory(api,{organizationId:org,channel:"whatsapp",contactKey:"outro"});
 assert.deepEqual(otherPerson.recent,[]);
 const secret={...base,outboundId:"wa-3",inbound:[{id:"wa-3",text:"meu CPF 123.456.789-01 e senha:segredo"}]};
 await recordDeliveredConversation(api,secret);
 assert.match(mem.messages.at(-2).text,/\[CPF\]/);
 assert.doesNotMatch(mem.messages.at(-2).text,/123.456.789-01|segredo/);
});
test("recupera conversas encerradas e atuais do MESMO contato sem misturar outro tenant",async()=>{
 const state=memory(),api=svc(state);
 const q={organizationId:"tenant-a",channel:"whatsapp",contactKey:"wa-0123"};
 await recordDeliveredConversation(api,{...q,outboundId:"old-1",
  inbound:[{id:"old-1",text:"prefiro suco sem leite"}],reply:"Entendi a preferência."});
 assert.equal(state.conversations.length,1);
 state.conversations[0].status="closed";
 await recordDeliveredConversation(api,{...q,outboundId:"new-1",
  inbound:[{id:"new-1",text:"me manda o cardápio"}],reply:"Veja nosso cardápio: https://next-delivery.base44.app/dgustar"});
 assert.equal(state.conversations.length,2);
 assert.equal(state.messages.length,4);
 assert.equal(state.messages.filter(m=>m.conversation_id===state.conversations[0].id).length,2);
 const loaded=await loadConversationMemory(api,{...q,message:"suco sem leite"});
 assert.equal(loaded.recent.length,4);
 assert.match(loaded.recent.map(x=>x.text).join(" "),/prefiro suco sem leite/);
 const isolated=await loadConversationMemory(api,{...q,organizationId:"tenant-b",message:"suco"});
 assert.equal(isolated.recent.length,0);
});
test("rajada de mensagens conserva feedback de cada correção explícita",async()=>{
 const state=memory(),api=svc(state);
 await recordDeliveredConversation(api,{organizationId:"tenant-a",channel:"whatsapp",contactKey:"c-234",
  outboundId:"batch-2",inbound:[
   {id:"batch-1",text:"esqueceu da coxinha?"},
   {id:"batch-2",text:"você já perguntou meu nome"}
  ],reply:"Ajustei o carrinho, e seu nome continua salvo."});
 assert.equal(state.messages.length,3);
 assert.deepEqual(state.feedback.map(x=>x.category),["missing_item","repeated_question"]);
});
test("corrigir erro cria sinal observável sem ensinar preços ou expor outro cliente",async()=>{
 const mem=memory(),api=svc(mem);
 const common={organizationId:"tenant-a",channel:"whatsapp",contactKey:"phone-123"};
 await recordDeliveredConversation(api,{...common,outboundId:"w1",inbound:[{id:"w1",text:"esqueceu da coxinha?"}],
  reply:"Incluí a coxinha."});
 assert.equal(mem.feedback.length,1);
 assert.equal(mem.feedback[0].category,"missing_item");
 assert.equal(mem.learning.length,0);
 await recordDeliveredConversation(api,{...common,outboundId:"w1",inbound:[{id:"w1",text:"esqueceu da coxinha?"}],
  reply:"Incluí a coxinha."});
 assert.equal(mem.feedback.length,1);
});

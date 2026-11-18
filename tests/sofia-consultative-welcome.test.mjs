import test from "node:test";
import assert from "node:assert/strict";
import {storeWelcome} from "../base44/functions/nexWhatsAppCommerce/salesStrategy.mjs";
import {isRecommendationRequest,recommendationCandidates,recommendFromCatalog} from "../base44/functions/nexWhatsAppCommerce/salesRecommendations.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
import {applyAgentAction,safeAgentReply} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const context=()=>({
 store:{organization_id:"dgustar",business_vertical:"food",public_slug:"dgustar",
  display_name:"Dgustar",is_open:true,accept_delivery:true,accept_pickup:true},
 profile:{display_name:"Lia",tone:"natural",use_emojis:true,short_replies:true},
 categories:[
  {id:"s",name:"Salgados",active:true},
  {id:"d",name:"Doces",active:true},
  {id:"b",name:"Bebidas",active:true}],
 products:[
  {id:"co",name:"Coxinha",category_id:"s",price:11,active:true,available:true,sort_order:1},
  {id:"pu",name:"Pudim",category_id:"d",price:9,active:true,available:true,sort_order:2},
  {id:"su",name:"Suco Natural",category_id:"b",price:8,active:true,available:true,sort_order:3},
  {id:"off",name:"Bolo indisponível",category_id:"d",price:7,active:true,available:false},
  {id:"paused",name:"Guaraná",category_id:"b",price:6,active:true,available:true,paused_until:"2099-01-01T00:00:00Z"}
 ],groups:[],zones:[]
});

test("opening is warm, spaced, includes the real menu link and asks only one question",()=>{
 const greeting=storeWelcome(context());
 assert.match(greeting,/^Olá! 😊 Sou a \*Lia\*, assistente da \*Dgustar\*/);
 assert.match(greeting,/\n\n👉 \*Veja nosso cardápio:\*\nhttps:\/\/next-delivery\.base44\.app\/dgustar\n\n/);
 assert.match(greeting,/ajudar a escolher e montar seu pedido aqui mesmo no WhatsApp/);
 assert.match(greeting,/prefere que eu te indique algo gostoso/);
 assert.equal((greeting.match(/\?/g)||[]).length,1);
 assert.doesNotMatch(greeting,/Algumas opções|•\s*\*|O atendimento está em andamento/);
 assert.ok(greeting.indexOf("next-delivery.base44.app")<greeting.indexOf("Se preferir"));
});

test("store-specific greeting retains owner configuration and vertical labels",()=>{
 const ctx=context();
 ctx.profile.greeting="Bem-vindo à nossa loja! 😊";
 assert.ok(storeWelcome(ctx).startsWith("Bem-vindo à nossa loja!"));
 const retail={...ctx,store:{...ctx.store,business_vertical:"retail",display_name:"Vitrine",public_slug:"vitrine"}};
 assert.match(storeWelcome(retail),/Veja nosso catálogo/);
 assert.doesNotMatch(storeWelcome(retail),/indique algo gostoso/);
});

test("recognize natural recommendation requests and avoid unrelated questions",()=>{
 for(const phrase of ["me indica ai","Me indica aí","o que você recomenda?","me sugere algo","não sei o que pedir",
   "tem alguma sugestão?","me ajuda a escolher","estou sem ideia"]){
  assert.equal(isRecommendationRequest(phrase),true,phrase);
 }
 for(const phrase of ["oi","qual o valor do pedido?","qual é a taxa de entrega?","pix","confirmar","retirada"]){
  assert.equal(isRecommendationRequest(phrase),false,phrase);
 }
});

test("suggestions include actual product and price, no fake popularity or unavailable items",()=>{
 const ctx=context();
 const reply=recommendFromCatalog("me indica aí",ctx,freshDraft());
 assert.match(reply,/\*Coxinha\* — R\$\s*11,00/);
 assert.match(reply,/\*Pudim\* — R\$\s*9,00/);
 assert.match(reply,/\*Suco Natural\* — R\$\s*8,00/);
 assert.doesNotMatch(reply,/Bolo indisponível|Guaraná|mais vendido|mais pedido|campeão de vendas/i);
 assert.match(reply,/Qual dessas opções te chamou mais atenção/);
 assert.deepEqual(recommendationCandidates("me indica ai",ctx).map(x=>x.id),["co","pu","su"]);
});

test("recommend savory when requested; don't push extra items into the existing cart",async()=>{
 const ctx=context();
 const draft={...freshDraft(),cart:[{product_id:"pu",quantity:1,selections:[]}]};
 const answer=await runAgentTurn({ctx,previous:{stage:"cart",draft},message:"me indica um salgado aí",key:"",fetchImpl:async()=>{throw Error("AI should not be needed");}});
 assert.equal(answer.engine,"agent_tool");
 assert.equal(answer.action,"verified_catalog_recommendation");
 assert.equal(answer.result.stage,"cart");
 assert.deepEqual(answer.result.draft.cart,draft.cart);
 assert.equal(answer.result.shouldCreate,false);
 assert.match(answer.result.reply,/Coxinha/);
 assert.doesNotMatch(answer.result.reply,/Pudim|Suco Natural/);
});

test("recommendation is answered without asking which product first or calling unavailable AI",async()=>{
 const ctx=context();
 const answer=await runAgentTurn({ctx,previous:{stage:"product",draft:freshDraft()},message:"me indica ai",key:"",fetchImpl:async()=>{throw Error("unexpected AI request");}});
 assert.equal(answer.engine,"agent_tool");
 assert.equal(answer.action,"verified_catalog_recommendation");
 assert.match(answer.result.reply,/Coxinha/);
 assert.doesNotMatch(answer.result.reply,/qual produto ou informação precisa|precisa me dizer qual produto/i);
 assert.equal(answer.result.draft.cart.length,0);
});

test("new consultation after completed sale moves to product without recreating order",async()=>{
 const ctx=context();
 const answer=await runAgentTurn({ctx,previous:{stage:"done",draft:freshDraft()},message:"o que você recomenda?",key:""});
 assert.equal(answer.result.stage,"product");
 assert.equal(answer.result.shouldCreate,false);
 assert.equal(answer.result.draft.cart.length,0);
});

test("greeting during ongoing chat never exposes internal tool instructions",()=>{
 const ctx=context();
 const prior={stage:"product",draft:freshDraft()};
 const response=applyAgentAction({previous:prior,message:"oi",plan:{intent:"greet",normalized_utterance:"oi"},ctx,mode:"test"});
 assert.match(response.reply,/Oi!|indicação/);
 assert.doesNotMatch(response.reply,/atendimento está em andamento|continue de onde o cliente parou/i);
 const bad={stage:"product",draft:freshDraft(),reply:"test"};
 for(const leak of [
  "O atendimento está em andamento; continue de onde o cliente parou.",
  "Pergunta livre; responda apenas com os dados autorizados da loja.",
  "Chame a ferramenta operate_next_delivery com current_state"
 ])assert.equal(safeAgentReply(leak,bad,ctx),"");
});

test("without verified available products Sofia doesn't fabricate recommendations",()=>{
 const ctx=context();
 ctx.products=ctx.products.map(p=>({...p,available:false}));
 const response=recommendFromCatalog("me indica ai",ctx);
 assert.match(response,/não tem opções disponíveis|confirmar as opções/);
 assert.doesNotMatch(response,/R\$\s*11,00|mais vendidos/);
});


test("real agent tool preserves official welcome layout without a second rewrite",async()=>{
 const ctx=context(),key="sk-"+"a".repeat(25);
 let calls=0;
 const fake=async()=>{
  calls++;
  if(calls>1)throw Error("a greeting must not be reformatted by a second model call");
  return {ok:true,status:200,json:async()=>({status:"completed",output:[{
   type:"function_call",name:"operate_next_delivery",call_id:"call-welcome",
   arguments:JSON.stringify({intent:"greet",normalized_utterance:"oi"})
  }]})};
 };
 const result=await runAgentTurn({ctx,previous:{stage:"start",draft:freshDraft()},message:"oi",mode:"test",key,fetchImpl:fake});
 assert.equal(calls,0); // saudação simples responde pelo motor verificado
 assert.equal(result.action,"verified_conversation_recovery");
 assert.equal(result.result.reply,storeWelcome(ctx));
 assert.match(result.result.reply,/\n\n👉 \*Veja nosso cardápio/);
 assert.equal(result.result.shouldCreate,false);
});

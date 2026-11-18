import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {applyAgentAction,parseAgentAction,safeAgentReply,agentStateSummary,ACTION_TOOL} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {runAgentTurn,addAgentHistory,agentInstructions} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
import {freshDraft,nextCommerceTurn,quoteDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const ctx=()=>({
 store:{organization_id:"tenant-a",public_slug:"dgustar",slug:"dgustar",business_vertical:"food",display_name:"Dgustar VG",is_open:true,
  accept_delivery:true,accept_pickup:true,delivery_fee_mode:"fixed",delivery_fee_default:0,payment_methods:["PIX","Dinheiro"]},
 profile:{display_name:"Lia",tone:"professional",use_emojis:true,short_replies:true,rules:[]},
 products:[
  {id:"co",name:"Coxinha",active:true,available:true,price:8,category_id:"s",sort_order:1},
  {id:"su",name:"Sucos Naturais",active:true,available:true,price:8,category_id:"b",sort_order:2},
  {id:"pu",name:"Pudim",active:true,available:true,price:10,category_id:"d",sort_order:3}
 ],
 categories:[{id:"s",name:"Salgados",active:true},{id:"b",name:"Bebidas",active:true},{id:"d",name:"Doces",active:true}],
 groups:[
  {id:"co-recheio",name:"Sabor da coxinha",product_ids:["co"],active:true,min_select:1,max_select:1,
   options:[{id:"frango",name:"Frango com Catupiry",active:true,price:0},{id:"carne",name:"Carne de sol com geleia de pimenta",price:3,active:true}]},
  {id:"su-sabor",name:"Sucos Naturais — escolha o sabor",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:1,
   options:[{id:"goiaba",name:"Goiaba",price:0,active:true},{id:"acerola",name:"Acerola",price:0,active:true}]},
  {id:"su-leite",name:"Suco — com ou sem leite?",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:2,
   options:[{id:"with",name:"Com Leite",price:0,active:true},{id:"without",name:"Sem leite",price:0,active:true}]}
 ],zones:[]
});
const KEY="sk-"+ "a".repeat(25);
const fromCart=()=>({stage:"cart",draft:{...freshDraft(),cart:[
 {product_id:"co",quantity:1,selections:[{group_id:"co-recheio",option_ids:["frango"]}]},
 {product_id:"su",quantity:1,selections:[{group_id:"su-sabor",option_ids:["goiaba"]},{group_id:"su-leite",option_ids:["with"]}]}
 ]}});
const response=(payload)=>({ok:true,status:200,json:async()=>payload});
function mockExchange(intent,reply,normalized=""){
 const calls=[];
 const mock=async(url,request)=>{
  assert.equal(url,"https://api.openai.com/v1/responses");
  const body=JSON.parse(request.body);
  assert.equal(body.store,false);
  assert.equal(body.model,"gpt-4.1-mini");
  calls.push(body);
  if(calls.length===1)return response({status:"completed",output:[{
   type:"function_call",name:"operate_next_delivery",call_id:"call-123",arguments:JSON.stringify({intent,normalized_utterance:normalized})
  }]});
  if(calls.length===2)return response({status:"completed",output:[{type:"message",content:[{type:"output_text",text:reply}]}]});
  throw Error("Unexpected third OpenAI request");
 };
 return {mock,calls};
}
test("OpenAI chama a ferramenta, mas a pergunta de checkout vem do estado verificado e não da reescrita",async()=>{
 const {mock,calls}=mockExchange("pickup","Claro! Para a retirada, me diz seu nome e como prefere pagar? 😊");
 const old=fromCart();
 const actual=await runAgentTurn({ctx:ctx(),previous:{...old,last_reply:"Quer acrescentar algum item?"},message:"RETIRADA",mode:"test",key:KEY,fetchImpl:mock});
 assert.equal(actual.engine,"agent_tool");
 assert.equal(actual.action,"pickup");
 assert.equal(actual.result.stage,"upsell");
 assert.equal(actual.result.draft.preferred_channel,"retirada");
 assert.equal(actual.result.draft.cart.length,2);
 assert.equal(actual.result.shouldCreate,false);
 const resumed=applyAgentAction({previous:{stage:actual.result.stage,draft:actual.result.draft},message:"sem adicionais",plan:{intent:"decline"},ctx:ctx(),mode:"test"});
 assert.equal(resumed.stage,"name");
 assert.equal(resumed.draft.channel,"pickup");
 assert.match(resumed.reply,/nome/);
 assert.doesNotMatch(actual.result.reply,/Quer adicionar algum produto ou finalizar/i);
 // No second model call can overwrite a verified checkout question or re-ask a supplied fact.
 assert.equal(calls.length,1);
 assert.equal(calls[0].tools[0].name,"operate_next_delivery");
 assert.equal(calls[0].tool_choice.name,"operate_next_delivery");
 assert.equal(calls[0].parallel_tool_calls,false);
 assert.equal(quoteDraft(actual.result.draft,ctx()).subtotal,16);
});
test("OpenAI controla recusa e finalização sem a pergunta robótica se repetir",()=>{
 const previous=fromCart();
 const finish=applyAgentAction({previous,message:"finaliza",plan:{intent:"finish"},ctx:ctx(),mode:"test"});
 assert.equal(finish.stage,"upsell");
 const no=applyAgentAction({previous:{stage:finish.stage,draft:finish.draft},message:"não meu amigo",plan:{intent:"decline"},ctx:ctx(),mode:"test"});
 assert.equal(no.stage,"channel");
 const pickup=applyAgentAction({previous:{stage:no.stage,draft:no.draft},message:"RETIRADA",plan:{intent:"pickup"},ctx:ctx(),mode:"test"});
 assert.equal(pickup.stage,"name");
 assert.equal(pickup.draft.channel,"pickup");
 assert.equal(pickup.draft.cart.length,2);
});
test("Lia opera dois produtos, recheios e sabores mesmo quando o pedido vem em uma mensagem",()=>{
 let prev={stage:"product",draft:freshDraft()};
 let r=applyAgentAction({previous:prev,message:"quero uma coxinha de frango e um suco de goiaba",plan:{intent:"add_items",normalized_utterance:"quero uma coxinha de frango e um suco de goiaba"},ctx:ctx()});
 assert.equal(r.stage,"complement_pair");
 assert.equal(r.draft.cart[0].product_id,"co");
 assert.equal(r.draft.pending.product_id,"su");
 assert.deepEqual(r.draft.pending.selections[0].option_ids,["goiaba"]);
 r=applyAgentAction({previous:{stage:r.stage,draft:r.draft},message:"com leite",plan:{intent:"choose_option"},ctx:ctx()});
 assert.equal(r.stage,"cart");
 assert.deepEqual(r.draft.cart.map(p=>p.product_id),["co","su"]);
 assert.equal(quoteDraft(r.draft,ctx()).subtotal,16);
});
test("ferramenta não pode registrar pedido sem confirmação explícita, mesmo se o modelo pedir",()=>{
 const staged=fromCart(),context=ctx();
 let toChannel=nextCommerceTurn(staged,"não",context);
 let toName=nextCommerceTurn({stage:toChannel.stage,draft:toChannel.draft},"retirada",context);
 let toReview=nextCommerceTurn({stage:toName.stage,draft:toName.draft},"Ana Silva; PIX",context);
 assert.equal(toReview.stage,"review");
 const prev={stage:"review",draft:toReview.draft};
 const guessed=applyAgentAction({previous:prev,message:"oi",plan:{intent:"confirm"},ctx:context,mode:"live"});
 assert.equal(guessed.shouldCreate,false);
 assert.equal(guessed.stage,"review");
 const confirmed=applyAgentAction({previous:prev,message:"confirmar",plan:{intent:"confirm"},ctx:context,mode:"live"});
 assert.equal(confirmed.shouldCreate,true);
 assert.equal(confirmed.stage,"submitting");
 assert.equal(confirmed.request.items.length,2);
});
test("modelo não consegue adicionar produto diferente do solicitado na normalização",()=>{
 const existing=applyAgentAction({previous:{stage:"product",draft:freshDraft()},message:"quero uma coxinha",plan:{
  intent:"add_items",normalized_utterance:"quero uma coxinha e dois pudins"
 },ctx:ctx()});
 assert.equal(existing.draft.pending.product_id,"co");
 assert.deepEqual(existing.draft.queued_products,[]);
});
test("resposta conversacional rejeita preço inventado e mantém recibo oficial",()=>{
 const context=ctx(),previous=fromCart();
 const result={...previous,reply:"teste"};
 assert.equal(safeAgentReply("Fica R$ 999,00, tudo bem?",result,context),"");
 assert.equal(safeAgentReply("Seu pedido vai custar R$ 16,00. Quer seguir?",result,context).length>0,true);
 assert.equal(safeAgentReply("Vou registrar agora", {...result,stage:"review"},context),"");
 assert.equal(safeAgentReply("Perfeito! Já escolhemos a retirada.", {...result,stage:"channel"},context),"");
});
test("IA jamais envia outro domínio ou omite o cardápio que condiciona o lembrete",()=>{
 const context=ctx();
 const greeting=nextCommerceTurn({stage:"start",draft:freshDraft()},"oi",context,"test");
 const link="https://next-delivery.base44.app/dgustar";
 assert.ok(greeting.reply.includes(link));
 assert.equal(safeAgentReply("Oi! 😊 Posso te ajudar?",greeting,context),"");
 assert.equal(safeAgentReply("Confira: https://outro-site.com/pagar",greeting,context),"");
 assert.equal(safeAgentReply("Olá! 😊 Escolha pelo cardápio: "+link,greeting,context).includes(link),true);
 const standalone={stage:"cart",draft:fromCart().draft,reply:"Pode me dizer como prefere seguir?"};
 assert.equal(safeAgentReply("Veja https://outro-site.com",standalone,context),"");
});

test("falha na API não simula uma conversa normal nem cria pedidos",async()=>{
 const previous=fromCart(),context=ctx();
 const offline=await runAgentTurn({ctx:context,previous,message:"retirada",key:"",mode:"test"});
 assert.equal(offline.engine,"unavailable");
 assert.equal(offline.result.stage,"cart");
 assert.equal(offline.result.shouldCreate,false);
 assert.match(offline.result.reply,/IA ainda não foi ativada|instabilidade/i);
 const down=await runAgentTurn({ctx:context,previous,message:"retirada",key:KEY,fetchImpl:async()=>{
  throw new Error("network");
 }});
 assert.equal(down.engine,"unavailable");
 assert.equal(down.result.draft.cart.length,2);
});
test("conversa possui memória persistível, sessão isolada e instruções de tool calling",()=>{
 const past=addAgentHistory([],"Oi","Olá! Como posso ajudar?");
 const history=addAgentHistory(past,"Quero uma coxinha","Claro! Qual sabor?");
 assert.deepEqual(history.map(x=>x.role),["user","assistant","user","assistant"]);
 assert.equal(history.at(-1).text,"Claro! Qual sabor?");
 const context=ctx();
 const instructions=agentInstructions(context,{mode:"live"});
 assert.match(instructions,/OBRIGATORIAMENTE.*ferramenta/);
 assert.match(instructions,/Next Delivery/);
 assert.match(instructions,/Frango com Catupiry/);
 const summary=agentStateSummary(context,"cart",fromCart().draft);
 assert.equal(summary.cart.items.length,2);
 assert.equal(summary.cart.subtotal,16);
 const toolData={type:"function_call",name:ACTION_TOOL.name,call_id:"call-1",
  arguments:JSON.stringify({intent:"pickup",normalized_utterance:"retirada"})};
 assert.deepEqual(parseAgentAction(toolData),{intent:"pickup",normalized_utterance:"retirada"});
 assert.throws(()=>parseAgentAction({...toolData,arguments:JSON.stringify({intent:"create_any_order",normalized_utterance:""})}),/AGENT_TOOL_ARGUMENTS_INVALID/);
 const source=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 assert.match(source,/await runAgentTurn\(/);
 assert.match(source,/agent_history:addAgentHistory/);
 assert.match(source,/if\(result.shouldCreate\)/);
 assert.doesNotMatch(source,/if\(shouldUseOpenAI\(stageBefore/);
});

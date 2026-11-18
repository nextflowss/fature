import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {applyAgentAction,safeAgentReply} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {paymentFromText,nameFromText,checkoutApproval,nextMissingDetail} from "../base44/functions/nexWhatsAppCommerce/checkoutConversationPolicy.mjs";
import {presentReview,quoteDraft,freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";

const ctx={
 store:{organization_id:"tenant-dgustar",display_name:"Dgustar VG",public_slug:"dgustar",business_vertical:"food",
  is_open:true,accept_delivery:true,accept_pickup:true,delivery_fee_mode:"fixed",delivery_fee_default:0,
  payment_methods:["PIX","Dinheiro"]},
 profile:{display_name:"Lia",tone:"professional",short_replies:true,use_emojis:true,rules:[]},
 categories:[],zones:[],
 products:[{id:"co",name:"Coxinha",price:8,active:true,available:true,sort_order:1},
  {id:"su",name:"Sucos Naturais",price:8,active:true,available:true,sort_order:2},
  {id:"pu",name:"Pudim",price:10,active:true,available:true,sort_order:3}],
 groups:[
  {id:"co-sabor",name:"Escolha o sabor da coxinha",product_ids:["co"],active:true,min_select:1,max_select:1,
   options:[{id:"frango",name:"Frango com Catupiry",price:0,active:true},{id:"carne",name:"Carne de sol",price:3,active:true}]},
  {id:"su-sabor",name:"Escolha o sabor do suco",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:1,
   options:[{id:"goiaba",name:"Goiaba",price:0,active:true},{id:"acerola",name:"Acerola",price:0,active:true}]},
  {id:"su-preparo",name:"Com ou Sem Leite?",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:2,
   options:[{id:"com",name:"Com leite",price:0,active:true},{id:"sem",name:"Sem leite",price:0,active:true}]}
 ]
};
const suco={product_id:"su",quantity:1,selections:[
 {group_id:"su-sabor",option_ids:["goiaba"]},{group_id:"su-preparo",option_ids:["com"]}]};
const coxinha={product_id:"co",quantity:1,selections:[{group_id:"co-sabor",option_ids:["frango"]}]};
const cart=(items=[suco,coxinha])=>({...freshDraft(),cart:structuredClone(items),channel:"pickup",upsell_shown:true});
const call=(stage,draft,message,intent="chat",mode="test")=>applyAgentAction({
 previous:{stage,draft},message,plan:{intent,normalized_utterance:message},ctx,mode
});

test("recupera sessão real: 2 itens, retirada e nome salvo com PIX misturado",()=>{
 const previous={...cart(),name:"Jacob vou pagar no pix",payment:""};
 const turn=call("cart",previous,"oi","greet");
 assert.equal(turn.stage,"review");
 assert.equal(turn.draft.name,"Jacob");
 assert.equal(turn.draft.payment,"PIX");
 assert.equal(turn.draft.cart.length,2);
 assert.equal(quoteDraft(turn.draft,ctx).total,16);
 assert.match(turn.reply,/Nome: Jacob/);
 assert.match(turn.reply,/Pagamento: PIX/);
 assert.match(turn.reply,/\*CONFIRMAR\*/);
 assert.doesNotMatch(turn.reply,/me envie.*chave pix/i);
 assert.equal((turn.reply.match(/CONFIRMAR/g)||[]).length,1);
});

test("entende nome e pagamento juntos independente de intent errado do modelo",()=>{
 const previous={...cart(),name:"",payment:""};
 const turn=call("name",previous,"Jacob vou pagar no pix","chat");
 assert.equal(turn.stage,"review");
 assert.equal(turn.draft.name,"Jacob");
 assert.equal(turn.draft.payment,"PIX");
 assert.equal(turn.draft.cart.length,2);
 const pay=call("payment",{...cart(),name:"Jacob",payment:""},"PIX","chat");
 assert.equal(pay.stage,"review");
 assert.equal(pay.draft.payment,"PIX");
 assert.equal(nameFromText("Meu nome é Ana Silva, vou pagar no Pix"),"Ana Silva");
 assert.equal(nameFromText("Jacob vou pagar no pix"),"Jacob");
 assert.equal(paymentFromText("vou pagar no pix",["Dinheiro"]),"");
});

test("confirma, sim, isso e ok após revisão registram diretamente uma única vez",()=>{
 for(const word of ["confirma","confirmar","sim","isso","ok"]){
  const d={...cart(),name:"Jacob",payment:"PIX"};
  const safe=call("review",d,word,"chat","test");
  assert.equal(safe.stage,"done",word);
  assert.equal(safe.shouldCreate,false,word);
  assert.match(safe.reply,/simulad/i);
  const live=call("review",d,word,"chat","live");
  assert.equal(live.stage,"submitting",word);
  assert.equal(live.shouldCreate,true,word);
  assert.equal(live.request.customer_name,"Jacob",word);
 }
 const premature=call("cart",{...cart(),name:"Jacob",payment:"PIX"},"confirma","confirm","live");
 assert.equal(premature.stage,"review"); // Need to show official quote first.
 assert.equal(premature.shouldCreate,false);
 assert.equal(checkoutApproval("Confirma"),true);
});

test("correção após checkout preserva tudo e não reabre ofertas ou campos",()=>{
 const old={...cart([suco]),name:"Jacob",payment:"PIX"};
 const correction=call("review",old,"Falta a coxinha de frango","add_items");
 assert.equal(correction.shouldCreate,false);
 assert.equal(correction.stage,"review");
 assert.equal(correction.draft.cart.length,2);
 assert.equal(correction.draft.channel,"pickup");
 assert.equal(correction.draft.name,"Jacob");
 assert.equal(correction.draft.payment,"PIX");
 assert.equal(correction.draft.upsell_shown,true);
 assert.equal(quoteDraft(correction.draft,ctx).total,16);
 assert.match(correction.reply,/Coxinha/);
 assert.match(correction.reply,/\*CONFIRMAR\*/);
 const confirm=call(correction.stage,correction.draft,"confirmar","confirm","test");
 assert.equal(confirm.stage,"done");
});

test("pedido com campo faltando só pergunta o que realmente falta",()=>{
 let d={...cart(),name:"Jacob",payment:""};
 const missing=call("cart",d,"confirma","confirm");
 assert.equal(missing.stage,"payment");
 assert.match(missing.reply,/pagar/i);
 assert.doesNotMatch(missing.reply,/nome.*completo/i);
 assert.equal(nextMissingDetail(missing.draft,ctx),"payment");
 const select=call(missing.stage,missing.draft,"Pix","payment");
 assert.equal(select.stage,"review");
 assert.equal(select.draft.payment,"PIX");
 assert.doesNotMatch(select.reply,/Taxa de entrega/i);
});

test("não solicita chave PIX, nome completo de novo nem solicita confirmações repetidas",()=>{
 const d={...cart(),name:"Jacob",payment:"PIX"};
 const result={stage:"cart",draft:d,reply:"Anotado!"};
 assert.equal(safeAgentReply("Pode me enviar a sua chave Pix para registrar o pedido?",result,ctx),"");
 assert.equal(safeAgentReply("Por favor confirme seu nome completo?",result,ctx),"");
 assert.equal(safeAgentReply("Você prefere entrega ou retirada?",result,ctx),"");
 assert.equal(safeAgentReply("Qual forma de pagamento vai usar?",result,ctx),"");
 assert.equal(safeAgentReply("Anotei tudo, Jacob! 😊 Quer mais algo? Posso confirmar o pagamento? E seu nome?",result,ctx),"");
 const read=presentReview(d,ctx);
 assert.equal((read.match(/\?/g)||[]).length,1);
 assert.doesNotMatch(read,/Taxa de entrega/i);
 assert.match(read,/\*Total: R\$\s+16,00\*/);
});

test("instruções da skill proíbem loops e coletar Pix do cliente",()=>{
 const skill=fs.readFileSync("base44/functions/nexWhatsAppCommerce/salesConversationSkill.mjs","utf8");
 const preview=fs.readFileSync("base44/functions/previewNex/salesConversationSkill.mjs","utf8");
 assert.equal(skill,preview);
 assert.match(skill,/NÃO REPETIR/);
 assert.match(skill,/chave Pix pessoal/i);
 assert.match(skill,/CONFIRMAÇÃO ÚNICA/);
});

test("rota verificada retoma revisão mesmo sem depender do modelo",async()=>{
 const d={...cart(),name:"Jacob vou pagar no pix",payment:""};
 const key="sk-"+"a".repeat(25);
 let calls=0;
 const fake=async(_url,opts)=>{
  const body=JSON.parse(opts.body);calls++;
  if(calls===1){
   assert.equal(body.tool_choice.name,"operate_next_delivery");
   return {ok:true,json:async()=>({status:"completed",output:[{
    type:"function_call",name:"operate_next_delivery",call_id:"call-a",
    arguments:JSON.stringify({intent:"chat",normalized_utterance:"oi"})
   }]})};
  }
  throw Error("No second LLM call needed for verified review");
 };
 const turn=await runAgentTurn({ctx,previous:{stage:"cart",draft:d},message:"oi",key,mode:"test",fetchImpl:fake});
 assert.equal(turn.result.stage,"review");
 assert.equal(turn.result.draft.name,"Jacob");
 assert.equal(turn.result.draft.payment,"PIX");
 assert.equal(calls,0);
 assert.equal(turn.action,"verified_conversation_recovery");
});

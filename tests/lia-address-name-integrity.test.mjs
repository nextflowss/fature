import test from "node:test";
import assert from "node:assert/strict";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {nextCommerceTurn,freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {isPlausibleName,nameFromText,streetNumberFromText,nextMissingDetail} from "../base44/functions/nexWhatsAppCommerce/checkoutConversationPolicy.mjs";
import {extractCheckoutBundle,extractVerifiedStreet} from "../base44/functions/nexWhatsAppCommerce/checkoutFacts.mjs";

const ctx={
 store:{organization_id:"tenant-1",display_name:"Loja",business_vertical:"food",public_slug:"dgustar",payment_methods:["PIX","Dinheiro"],
  delivery_fee_mode:"zone",is_open:true,accept_delivery:true,accept_pickup:true},
 profile:{display_name:"Lia",short_replies:true,use_emojis:true},
 products:[{id:"co",name:"Coxinha",active:true,available:true,price:8}],
 categories:[],groups:[],zones:[{id:"z1",name:"Centro",active:true,fee:3}]
};
const draft=()=>({...freshDraft(),cart:[{product_id:"co",quantity:1,selections:[]}],
 channel:"delivery",zone_id:"z1",district:"Centro",street:"",number:"",name:"",payment:"",checkout_started:true,upsell_shown:true});
const act=(stage,d,msg,intent="chat",mode="test")=>applyAgentAction({
 previous:{stage,draft:d},message:msg,plan:{intent,normalized_utterance:msg},ctx,mode
});
test("valida rua e número em vez de copiar texto livre ou o cliente",()=>{
 for(const x of [
  "Rua da Liberdade próximo ao espetinho",
  "José Sousa e vou pagar em dinheiro",
  "Já mandei",
  "Rua da Liberdade, José Sousa",
  "Rua da Liberdade, 120 José Sousa e pagar no Pix".replace("120 ","sem numero ")
 ])assert.equal(extractVerifiedStreet(x),null,x);
 assert.deepEqual(streetNumberFromText("Rua da Liberdade, 120"),{street:"Rua da Liberdade",number:"120"});
 const multi=extractCheckoutBundle("Rua da Liberdade, 120\nJosé Sousa e vou pagar em dinheiro");
 assert.deepEqual(multi.address,{street:"Rua da Liberdade",number:"120"});
 assert.equal(multi.other,"José Sousa e vou pagar em dinheiro");
});
test("nome nunca pode ser frase solta ou confirmação",()=>{
 for(const text of ["Já mandei","Já enviei","Qual valor","Não entendi","quero coxinha","dinheiro","rua da liberdade","o pedido","Me manda","CONFIRMAR"]){
  assert.equal(isPlausibleName(text),false,text);
  assert.equal(nameFromText(text),"",text);
 }
 assert.equal(nameFromText("José Sousa"),"José Sousa");
 assert.equal(nameFromText("José Sousa e vou pagar em dinheiro"),"José Sousa");
 assert.equal(nameFromText("Meu nome é Ana Silva, vou pagar no Pix"),"Ana Silva");
});
test("frase única com rua + número + nome + dinheiro armazena campos distintos",()=>{
 const r=act("address",draft(),"Rua da Liberdade, 120\nJosé Sousa e vou pagar em dinheiro","chat");
 assert.equal(r.stage,"change");
 assert.equal(r.draft.street,"Rua da Liberdade");
 assert.equal(r.draft.number,"120");
 assert.equal(r.draft.name,"José Sousa");
 assert.equal(r.draft.payment,"Dinheiro");
 assert.equal(nextMissingDetail(r.draft,ctx),"change");
 assert.doesNotMatch(r.draft.street,/(?:Jos[eé]|dinheiro)/);
 assert.doesNotMatch(r.draft.number,/(?:Jos[eé]|dinheiro)/);
 const done=act("change",r.draft,"Não","chat");
 assert.equal(done.stage,"review");
 assert.match(done.reply,/José Sousa/);
 assert.match(done.reply,/Rua da Liberdade, 120/);
 assert.equal(done.draft.payment,"Dinheiro");
});
test("mensagem Já mandei não vira nome ou endereço e não permite checkout",()=>{
 const d={...draft(),street:"Rua da Liberdade",number:"120"};
 let r=act("name",d,"Já mandei","chat");
 assert.notEqual(r.stage,"review");
 assert.equal(r.draft.name,"");
 assert.equal(r.shouldCreate,false);
 r=act("address",draft(),"Já mandei","chat");
 assert.equal(r.draft.street,"");
 assert.equal(r.draft.number,"");
 assert.equal(r.shouldCreate,false);
 const old={...draft(),street:"Rua da Liberdade",number:"120",name:"Já mandei",payment:"Dinheiro",cash_change_answered:true};
 const check=act("cart",old,"finaliza","finish");
 assert.notEqual(check.stage,"review");
 assert.equal(check.draft.name,"");
});
test("suporte sem separador no endereço não escolhe dados inventados",()=>{
 const d=draft();
 const r=act("address",d,"Centro, rua da liberdade próximo ao espetinho toma nocu","address");
 assert.equal(r.stage,"address");
 assert.equal(r.draft.street,"");
 assert.equal(r.draft.name,"");
});
test("fluxo clássico continua aceitando nome e rua válidos",()=>{
 let d=draft();
 const street=act("address",d,"Rua C, 11","address");
 assert.equal(street.stage,"name");
 assert.equal(street.draft.street,"Rua C");
 d=street.draft;
 const name=act("name",d,"José Sousa","chat");
 assert.equal(name.stage,"payment");
 const pay=act("payment",name.draft,"PIX","chat");
 assert.equal(pay.stage,"review");
});
test("motor puro não aceita rua sem número e recusa nome frase",()=>{
 const d=draft();
 const road=nextCommerceTurn({stage:"address",draft:d},"Rua da Liberdade próximo ao mercado",ctx,"test");
 assert.equal(road.stage,"address");
 assert.equal(road.draft.street,"");
 const name=nextCommerceTurn({stage:"name",draft:{...d,street:"Rua C",number:"11"}},"Já mandei",ctx,"test");
 assert.equal(name.stage,"name");
 assert.equal(name.draft.name,"");
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {findRequestedProducts} from "../base44/functions/nexWhatsAppCommerce/conversationIntent.mjs";
import {nextCommerceTurn,freshDraft,quoteDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {instructionsForNex,nexBusinessContext} from "../base44/functions/nexWhatsAppCommerce/openaiPrompt.mjs";

const store={organization_id:"test-tenant",public_slug:"dgustar",display_name:"Dgustar VG",business_vertical:"food",payment_methods:["PIX","Dinheiro"],accept_delivery:true,accept_pickup:true,is_open:true,delivery_fee_mode:"fixed",delivery_fee_default:0};
const products=[
 {id:"co",name:"Coxinha",price:8,active:true,available:true,sort_order:1},
 {id:"su",name:"Sucos Naturais",price:8,active:true,available:true,sort_order:2},
 {id:"pu",name:"Pudim",price:10,active:true,available:true,sort_order:3}
];
const groups=[
 {id:"co-recheio",name:"Escolha qual o sabor da coxinha",product_ids:["co"],active:true,min_select:1,max_select:1,sort_order:1,
 options:[{id:"co-carne",name:"Carne de sol com geleia de pimenta",price:3,active:true},{id:"co-frango",name:"Frango com Catupiry",price:0,active:true}]},
 {id:"su-sabor",name:"Sucos Naturais — escolha o sabor",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:1,
 options:[{id:"su-acerola",name:"Acerola",price:0,active:true},{id:"su-goiaba",name:"Goiaba",price:0,active:true}]},
 {id:"su-leite",name:"Suco — com ou sem leite?",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:2,
 options:[{id:"su-com",name:"Com Leite",price:0,active:true},{id:"su-sem",name:"Sem leite",price:0,active:true}]}
];
const profile={display_name:"Lia",tone:"professional",short_replies:true,use_emojis:true,rules:[]};
const ctx={store,products,categories:[],groups,zones:[],profile};
const step=(prev,text,mode="test")=>nextCommerceTurn(prev,text,ctx,mode);
const state=r=>({stage:r.stage,draft:r.draft});

test("texto do cliente com dois produtos não perde coxinha nem suco",()=>{
 const text="quero uma coxinha de frango e um suco de goiaba";
 const recognized=findRequestedProducts(text,products);
 assert.deepEqual(recognized.map(x=>x.product_id),["co","su"]);
 let r=step({stage:"product",draft:freshDraft()},text);
 assert.equal(r.stage,"complement_pair");
 assert.equal(r.draft.pending.product_id,"su");
 assert.deepEqual(r.draft.cart.map(x=>x.product_id),["co"]);
 assert.deepEqual(r.draft.pending.selections[0].option_ids,["su-goiaba"]);
 assert.match(r.reply,/goiaba/i);
 assert.match(r.reply,/com leite|sem leite/i);
 r=step(state(r),"com leite");
 assert.equal(r.stage,"cart");
 assert.deepEqual(r.draft.cart.map(x=>x.product_id),["co","su"]);
 assert.deepEqual(r.draft.cart[0].selections[0].option_ids,["co-frango"]);
 assert.deepEqual(r.draft.cart[1].selections.map(x=>x.option_ids[0]),["su-goiaba","su-com"]);
 assert.equal(quoteDraft(r.draft,ctx).subtotal,16);
});

test("finaliza, não e não meu amigo nunca prendem o carrinho numa pergunta repetida",()=>{
 let r=step({stage:"product",draft:freshDraft()},"sucos naturais");
 assert.equal(r.stage,"complement_pair");
 r=step(state(r),"goiaba com leite");
 assert.equal(r.stage,"cart");
 assert.equal(r.draft.cart.length,1);
 r=step(state(r),"finaliza");
 assert.ok(["upsell","channel"].includes(r.stage));
 if(r.stage==="upsell"){
  assert.match(r.reply,/pudim|sobremesa|adicionar/i);
  r=step(state(r),"não");
 }
 assert.equal(r.stage,"channel");
 assert.match(r.reply,/entrega|retirada/i);
 r=step(state(r),"retirada");
 assert.equal(r.stage,"name");
});

test("não como resposta a 'quer acrescentar?' significa seguir, sem reiniciar o pedido",()=>{
 let r=step({stage:"product",draft:freshDraft()},"coxinha");
 r=step(state(r),"frango");
 assert.equal(r.stage,"cart");
 const before=r.draft.cart.map(x=>x.product_id);
 r=step(state(r),"não meu amigo");
 assert.equal(r.stage,"channel");
 assert.deepEqual(r.draft.cart.map(x=>x.product_id),before);
});

test("o prompt skill descreve memória, objeções, múltiplos itens e proíbe formulário repetitivo",()=>{
 const business=nexBusinessContext({...ctx,rules:[]});
 const prompt=instructionsForNex(profile,business,{simulation:false});
 assert.match(prompt,/n[aã]o repita.*pergunt/i);
 assert.match(prompt,/vários|vários itens|múltiplos|mais de um/i);
 assert.match(prompt,/finaliza|finalizar/i);
 assert.match(prompt,/n[aã]o.*adicionar/i);
 assert.match(prompt,/confirmar|confirmação/i);
 const skill=fs.readFileSync("base44/functions/nexWhatsAppCommerce/salesConversationSkill.mjs","utf8");
 assert.equal(skill,fs.readFileSync("base44/functions/previewNex/salesConversationSkill.mjs","utf8"));
 assert.match(skill,/finaliza/);
 assert.match(skill,/frango|coxinha/i);
 assert.match(skill,/goiaba/i);
 assert.match(skill,/n[aã]o/i);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {findRequestedProducts} from "../base44/functions/nexWhatsAppCommerce/conversationIntent.mjs";
import {nextCommerceTurn,freshDraft,quoteDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {whatsappToMarkdown} from "../src/components/delivery/nex/whatsappMarkdown.mjs";

const fixture=()=>({
 store:{organization_id:"dgustar",business_vertical:"food",public_slug:"dgustar",slug:"loja-demo",display_name:"Dgustar VG",
  is_open:true,accept_delivery:true,accept_pickup:true,delivery_fee_mode:"zone",payment_methods:["PIX","Dinheiro"],
  address_street:"Rua da Liberdade",address_number:"120"},
 profile:{display_name:"Lia",tone:"casual",short_replies:true,use_emojis:true},
 categories:[{id:"sal",name:"Salgados",active:true},{id:"beb",name:"Bebidas",active:true},{id:"doc",name:"Doces e Bombons",active:true}],
 products:[
  {id:"coxinha",name:"Coxinha",price:8,category_id:"sal",active:true,available:true,sort_order:0},
  {id:"suco",name:"Sucos Naturais",price:8,category_id:"beb",active:true,available:true,sort_order:1},
  {id:"pudim",name:"Pudim",price:10,category_id:"doc",active:true,available:true,sort_order:2}
 ],
 groups:[
  {id:"recheio",name:"Escolha qual o sabor da coxinha",active:true,product_ids:["coxinha"],min_select:1,max_select:1,sort_order:1,
   options:[{id:"sol",name:"Carne de sol com geleia de pimenta",price:3,active:true,sort_order:1},{id:"frango",name:"Frango com Catupiry",price:0,active:true,sort_order:2}]},
  {id:"sabor",name:"Sucos Naturais — escolha o sabor",active:true,product_ids:["suco"],min_select:1,max_select:1,sort_order:1,
   options:[{id:"acerola",name:"Acerola",price:0,active:true,sort_order:1}]},
  {id:"leite",name:"Suco — com ou sem leite?",active:true,product_ids:["suco"],min_select:1,max_select:1,sort_order:2,
   options:[{id:"com",name:"Com Leite",price:0,active:true,sort_order:1},{id:"sem",name:"Sem leite",price:0,active:true,sort_order:2}]}
 ],
 zones:[{id:"centro",name:"Centro",fee:3,active:true,sort_order:1}]
});
const play=(messages,ctx=fixture(),mode="test")=>{
 const history=[];let state={stage:"start",draft:freshDraft()};
 for(const message of messages){
  const result=nextCommerceTurn(state,message,ctx,mode);history.push(result);
  state={stage:result.stage,draft:result.draft};
 }
 return {history,last:history.at(-1),ctx};
};
test("identifica coxinha e suco no mesmo pedido, sem esquecer o segundo produto",()=>{
 const ctx=fixture();
 assert.deepEqual(findRequestedProducts("Quero uma coxinha e um suco.",ctx.products),[
  {product_id:"coxinha",quantity:1},{product_id:"suco",quantity:1}
 ]);
 assert.deepEqual(findRequestedProducts("2 coxinhas e 3 sucos",ctx.products),[
  {product_id:"coxinha",quantity:2},{product_id:"suco",quantity:3}
 ]);
 const first=play(["Quero uma coxinha e um suco."]).last;
 assert.equal(first.stage,"complement");
 assert.deepEqual(first.draft.queued_products.map(({product_id,quantity})=>({product_id,quantity})),[{product_id:"suco",quantity:1}]);
 assert.equal(first.draft.queued_products[0].detail,"");
 assert.match(first.reply,/Certo|Coxinha/i);
 assert.doesNotMatch(first.reply,/meu bem|Aiii|arrasou|diva|💖/i);
});
test("após o sabor da coxinha, pergunta naturalmente o sabor e o leite do suco já solicitado",()=>{
 const {history,last}=play(["Quero uma coxinha e um suco.","Frango"]);
 assert.equal(last.stage,"complement_pair");
 assert.equal(last.draft.cart.length,1);
 assert.equal(last.draft.cart[0].product_id,"coxinha");
 assert.equal(last.draft.pending.product_id,"suco");
 assert.match(last.reply,/suco|Sucos Naturais/i);
 assert.match(last.reply,/leite/i);
 assert.doesNotMatch(last.reply,/Responda pelo número|escolha 1/i);
 assert.equal(history[0].shouldCreate,false);
});
test("Lia conclui pedido composto sem repetições e mostra comanda antes de confirmar",()=>{
 const lines=["Quero uma coxinha e um suco.","frango","Acerola sem leite","finalizar","não","retirada","Ana Silva; PIX"];
 const {history,last,ctx}=play(lines);
 assert.equal(history[2].stage,"cart");
 assert.equal(history[2].draft.cart.length,2);
 assert.equal(last.stage,"review");
 assert.match(last.reply,/Coxinha/);
 assert.match(last.reply,/Sucos Naturais/);
 assert.match(last.reply,/Frango com Catupiry/);
 assert.match(last.reply,/Acerola, Sem leite/);
 assert.match(last.reply,/CONFIRMAR/);
 assert.equal(quoteDraft(last.draft,{...ctx,products:ctx.products}).total,16);
 assert.equal(last.shouldCreate,false);
 const done=play([...lines,"CONFIRMAR"]);
 assert.equal(done.last.stage,"done");
 assert.equal(done.last.shouldCreate,false);
 assert.match(done.last.reply,/simulad/i);
 const live=play([...lines,"CONFIRMAR"],ctx,"live");
 assert.equal(live.history.at(-2).shouldCreate,false);
 assert.equal(live.last.shouldCreate,true);
 assert.equal(live.last.request.items.length,2);
 assert.equal(live.last.request.expected_total,16);
});
test("resposta de preço consulta o cardápio e não acrescenta produtos acidentalmente",()=>{
 const {last}=play(["quanto custa a coxinha?"]);
 assert.equal(last.stage,"product");
 assert.equal(last.draft.cart.length,0);
 assert.match(last.reply,/R\$\s?8,00/);
});
test("vozes informais são opt-in: loja com tom natural mantém respostas neutras",()=>{
 const neutral=fixture();neutral.profile.tone="natural";
 const result=play(["Quero uma coxinha e um suco."],neutral).last;
 assert.equal(result.stage,"complement");
 assert.doesNotMatch(result.reply,/Aiii|meu bem|arrasou/i);
});
test("simulador transforma asterisco do WhatsApp em negrito Markdown seguro",()=>{
 assert.equal(whatsappToMarkdown("*RESUMO DO PEDIDO* e **total**"),"**RESUMO DO PEDIDO** e **total**");
 assert.equal(whatsappToMarkdown("*Coxinha*\n*CONFIRMAR*"),"**Coxinha**\n**CONFIRMAR**");
 const view=fs.readFileSync("src/components/delivery/nex/NexCommercePreview.jsx","utf8");
 assert.match(view,/ReactMarkdown/);
 assert.match(view,/whatsappToMarkdown\(text\)/);
 assert.doesNotMatch(view,/dangerouslySetInnerHTML/);
});

test("Lia responde se tem coxinha, sem lançar item a partir de uma pergunta",()=>{
 const {last}=play(["Tem coxinha hoje?"]);
 assert.equal(last.stage,"product");
 assert.equal(last.shouldCreate,false);
 assert.equal(last.draft.cart.length,0);
 assert.match(last.reply,/Temos sim!/);
 assert.match(last.reply,/R\$\s?8,00/);
});
test("Lia reconhece apelido único de bairro sem mudar a taxa de entrega",()=>{
 const ctx=fixture();
 ctx.zones.push({id:"cohab-nova",name:"Santa Maria (Cohab Nova)",fee:4,active:true,sort_order:2});
 const result=nextCommerceTurn({stage:"zone",draft:{...freshDraft(),channel:"delivery"}},"Cohab Nova",ctx,"test");
 assert.equal(result.stage,"address");
 assert.equal(result.draft.zone_id,"cohab-nova");
 assert.equal(result.draft.district,"Santa Maria (Cohab Nova)");
 assert.match(result.reply,/R\$\s?4,00/);
});

test("estilo profissional mantém uma conversa cordial mesmo com vários itens",()=>{
 const ctx=fixture();
 ctx.profile.tone="professional";
 const {history,last}=play(["Quero uma coxinha e um suco.","Frango"],ctx);
 assert.equal(last.stage,"complement_pair");
 assert.equal(last.draft.cart.length,1);
 assert.equal(last.draft.pending.product_id,"suco");
 for(const result of history){
  assert.doesNotMatch(result.reply,/meu bem|anotadinho|aiii|arrasou|diva|amor|💖|💕/i);
 }
 assert.match(last.reply,/sabor/i);
 assert.match(last.reply,/leite/i);
});

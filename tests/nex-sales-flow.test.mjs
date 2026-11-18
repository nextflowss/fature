import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {nextCommerceTurn,freshDraft,activeGroups,quoteDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {crossSellSuggestions,confirmedOrderMessage} from "../base44/functions/nexWhatsAppCommerce/salesPlaybook.mjs";
import {nexBusinessContext,instructionsForNex} from "../base44/functions/previewNex/openaiPrompt.mjs";

const fixture=()=>({
 store:{organization_id:"empresa-a",slug:"dgustar",public_slug:"dgustar",display_name:"Dgustar VG",
  business_vertical:"food",delivery_fee_mode:"zone",address_street:"Rua da Liberdade",address_number:"120",
  payment_methods:["PIX","Dinheiro","Cartão de crédito"],is_open:true,accept_delivery:true,accept_pickup:true},
 products:[
  {id:"food",name:"Coxinha",price:8,category_id:"salgados",active:true,available:true,sort_order:1},
  {id:"juice",name:"Sucos Naturais",price:8,category_id:"bebidas",active:true,available:true,sort_order:2},
  {id:"dessert",name:"Pudim",price:10,category_id:"sobremesas",active:true,available:true,sort_order:3}
 ],
 categories:[{id:"salgados",name:"Salgados",active:true},{id:"bebidas",name:"Bebidas",active:true},{id:"sobremesas",name:"Doces e Bombons",active:true}],
 groups:[
  {id:"upsell-b",name:"Upsell Bebidas",active:true,min_select:0,max_select:1,product_ids:["food"],
   options:[{id:"ups-o",name:"Refrigerante inventado",price:5,active:true}]},
  {id:"flavor",name:"Sucos Naturais — escolha o sabor",active:true,min_select:1,max_select:1,product_ids:["juice"],sort_order:1,
   options:[{id:"acerola",name:"Acerola",price:0,active:true},{id:"caja",name:"Cajá",price:2,active:true}]},
  {id:"milk",name:"Suco — com ou sem leite?",active:true,min_select:1,max_select:1,product_ids:["juice"],sort_order:2,
   options:[{id:"with",name:"Com leite",price:0,active:true},{id:"without",name:"Sem leite",price:0,active:true}]}
 ],
 zones:[{id:"centro",name:"Centro",fee:3,active:true}],
 profile:{display_name:"Lia",short_replies:true,use_emojis:false,rules:[]}
});
function walk(messages,mode="test",ctx=fixture()){
 let state={stage:"start",draft:freshDraft()};const history=[];
 for(const text of messages){
  const r=nextCommerceTurn(state,text,ctx,mode);
  history.push(r);state={stage:r.stage,draft:r.draft};
 }
 return {history,last:history.at(-1),ctx};
}
const checkout=["Oi","Coxinha","finalizar","3","Acerola sem leite","delivery","Centro","Ana Silva; Rua das Flores, 22; PIX"];

test("Nex oferece bebida e sobremesa na mesma mensagem, sem oferecer item inventado de grupo Upsell",()=>{
 const {history}=walk(checkout);
 assert.equal(history[2].stage,"upsell");
 assert.match(history[2].reply,/Sucos Naturais/);
 assert.match(history[2].reply,/Pudim/);
 assert.doesNotMatch(history[2].reply,/Refrigerante inventado/);
 assert.equal(activeGroups(fixture().groups,"food").length,0);
 assert.equal(history[3].stage,"complement_pair");
 assert.match(history[3].reply,/sabor/i);
 assert.match(history[3].reply,/com leite|sem leite/i);
 assert.doesNotMatch(history[3].reply,/goiaba com leite/i);
 assert.match(history[3].reply,/Acerola com leite/i);
 assert.equal(history[4].stage,"channel");
 assert.equal(history[4].draft.cart.length,3);
});

test("suco aceita sabor e com/sem leite na mesma resposta, preserva opções e preço",()=>{
 const {last,history,ctx}=walk(checkout);
 assert.equal(last.stage,"review");
 assert.equal(last.draft.cart.length,3);
 assert.deepEqual(last.draft.cart[1].selections.map(r=>r.option_ids[0]),["acerola","without"]);
 assert.match(last.reply,/Acerola, Sem leite/);
 assert.match(last.reply,/R\$\s?29,00/);
 assert.match(last.reply,/CONFIRMAR/);
 assert.equal(quoteDraft(last.draft,ctx).total,29);
 assert.equal(history.length,8);
});

test("endereço, nome e pagamento podem ser coletados juntos; faltando dados o fluxo pergunta apenas o necessário",()=>{
 const fast=walk(checkout);
 assert.equal(fast.last.stage,"review");
 assert.equal(fast.last.draft.name,"Ana Silva");
 assert.equal(fast.last.draft.street,"Rua das Flores");
 assert.equal(fast.last.draft.payment,"PIX");
 const legacy=walk(["Oi","Coxinha","finalizar","0","retirada","Ana Silva","PIX"]);
 assert.equal(legacy.last.stage,"review");
 assert.equal(legacy.last.draft.channel,"pickup");
});

test("pedido só pode ser criado depois de CONFIRMAR e usa valor aprovado pelo cliente",()=>{
 const simulated=walk([...checkout,"CONFIRMAR"]);
 assert.equal(simulated.last.shouldCreate,false);
 assert.equal(simulated.last.stage,"done");
 assert.match(simulated.last.reply,/Comanda simulada/);
 assert.match(simulated.last.reply,/sem venda ou cobrança real/);
 const real=walk([...checkout,"CONFIRMAR"],"live");
 assert.equal(real.history.at(-2).shouldCreate,false);
 assert.equal(real.last.shouldCreate,true);
 assert.equal(real.last.stage,"submitting");
 assert.equal(real.last.request.expected_total,29);
 assert.equal(real.last.request.items.length,3);
 assert.equal(real.last.request.delivery_zone_id,"centro");
 assert.equal(real.last.request.payment_method,"PIX");
});

test("a comanda WhatsApp informa o status real e nunca anuncia preparo antes de aceite",()=>{
 const {last,ctx}=walk(checkout);
 const receiptData={order_number:"123456",total:29,estimated_delivery_time:"30-45 min"};
 const received=confirmedOrderMessage(last.draft,{...ctx,quote:quoteDraft},{...receiptData,status:"received"});
 assert.match(received,/aguardando (o )?aceite/i);
 assert.doesNotMatch(received,/aceito e em preparação/i);
 assert.doesNotMatch(received,/1x Sucos Naturais/);
 assert.doesNotMatch(received,/Acerola, Sem leite/);
 assert.match(received,/R\$\s?29,00/);
 const preparing=confirmedOrderMessage(last.draft,{...ctx,quote:quoteDraft},{...receiptData,status:"preparing"});
 assert.match(preparing,/PEDIDO ACEITO/i);
 assert.match(preparing,/em preparação/i);
 assert.match(preparing,/Resumo do pedido/);
 assert.match(preparing,/Comanda #123456/);
});

test("memória comercial usa cadastro por loja, link do cardápio, regras e taxa sem inventar dados",()=>{
 const ctx=fixture();
 const memory=nexBusinessContext({...ctx,rules:[{active:true,text:"Atender com poucas perguntas."}]});
 assert.equal(memory.store,"Dgustar VG");
 assert.equal(memory.publicMenuUrl,"https://next-delivery.base44.app/dgustar");
 assert.equal(memory.storeLocation.street,"Rua da Liberdade");
 assert.ok(memory.categories.includes("Bebidas"));
 assert.equal(memory.deliveryFee.type,"by_zone");
 const prompt=instructionsForNex(ctx.profile,memory);
 assert.match(prompt,/Poucas perguntas|poucas perguntas/i);
 assert.match(prompt,/memória comercial/i);
 assert.match(prompt,/Atender com poucas perguntas/);
});

test("checkout canônico valida total combinado e retorna status do pedido",()=>{
 const source=fs.readFileSync("base44/functions/createNativeOrder/entry.ts","utf8");
 const handler=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const panel=fs.readFileSync("src/components/delivery/nex/NexPanel.jsx","utf8");
 assert.match(source,/body\.expected_total/);
 assert.match(source,/status: order\.status/);
 assert.match(source,/status: existing\.status/);
 assert.match(handler,/confirmedOrderMessage\(result\.draft/);
 assert.match(panel,/<NexCommercePreview organizationId=\{organizationId\}\/>/);
});

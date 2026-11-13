import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {paymentOptions,nextCommerceTurn,freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const read = filename => fs.readFileSync(filename,"utf8");
const methods=["PIX","Dinheiro","Cartão de débito","Cartão de crédito"];
const ctx={
 store:{display_name:"Dgustar VG",public_slug:"dgustar",business_vertical:"food",
  is_open:true,accept_delivery:true,accept_pickup:true,delivery_fee_mode:"zone",
  payment_methods:methods},
 products:[{id:"1",name:"Suco",price:10,active:true,available:true}],
 categories:[],groups:[],zones:[{id:"centro",name:"Centro",fee:3,active:true}],
 profile:{display_name:"So",tone:"natural",short_replies:true}
};

test("formas observadas nos pedidos do InstaDelivery aparecem separadas, sem incluir cartão genérico",()=>{
 assert.deepEqual(paymentOptions(ctx.store),methods);
 assert.deepEqual(paymentOptions({payment_methods:["Cartão"]}),["Cartão"]);
 assert.deepEqual(paymentOptions({payment_methods:[]}),[]);
});

test("atendimento do Nex distingue crédito de débito e preserva o método aceito",()=>{
 const draft={...freshDraft(),channel:"pickup",name:"Pessoa Teste",phone:"98999999999",
  cart:[{product_id:"1",quantity:1,selected_complements:[]}]};
 const debit=nextCommerceTurn({stage:"payment",draft},"cartão de débito",ctx,"test");
 assert.equal(debit.stage,"review");
 assert.equal(debit.draft.payment,"Cartão de débito");
 const credit=nextCommerceTurn({stage:"payment",draft},"cartão de crédito",ctx,"test");
 assert.equal(credit.stage,"review");
 assert.equal(credit.draft.payment,"Cartão de crédito");
 const generic=nextCommerceTurn({stage:"payment",draft},"cartão",ctx,"test");
 assert.equal(generic.stage,"payment");
 assert.match(generic.reply,/PIX|Dinheiro|Cartão/);
});
test("checkout valida métodos de pagamento no servidor e no painel",()=>{
 const checkout=read("base44/functions/createNativeOrder/entry.ts");
 assert.match(checkout,/store\.payment_methods\.includes\(paymentMethod\)/);
 assert.match(checkout,/Escolha uma forma de pagamento habilitada pela empresa/);
 const manager=read("base44/functions/manageStoreDetails/entry.ts");
 assert.match(manager,/Cartão de crédito/);
 assert.match(manager,/Cartão de débito/);
 const ui=read("src/components/delivery/StorePanel.jsx");
 assert.match(ui,/Cartão de débito/);
 assert.match(ui,/Cartão de crédito/);
});

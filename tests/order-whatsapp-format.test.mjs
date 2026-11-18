import test from "node:test";
import assert from "node:assert/strict";
import {formatCustomerOrderMessage} from "../base44/functions/nexWhatsAppCommerce/orderMessageFormat.mjs";
import {orderStatusNotice,statusNotificationEligible} from "../base44/functions/nexWhatsAppCommerce/orderStatusNotifications.mjs";
import {confirmedOrderMessage} from "../base44/functions/nexWhatsAppCommerce/salesPlaybook.mjs";
import {freshDraft,presentReview} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const products=[
 {id:"co",name:"Coxinha",price:8,active:true,available:true},
 {id:"re",name:"Coca-Cola Zero 350ml",price:6,active:true,available:true}
];
const items=[
 {quantity:1,name:"Coxinha",total:8,selected_complements:[{options:[{name:"Frango com Catupiry"}]}]},
 {quantity:1,name:"Coca-Cola Zero 350ml",total:6,selected_complements:[]}
];
const store={display_name:"Dgustar",address_street:"Rua da Liberdade",address_number:"12",
 estimated_delivery_time:"30–45 min",delivery_fee_mode:"fixed",delivery_fee_default:5,payment_methods:["PIX"]};
const order=(changes={})=>({
 id:"order67972D",ticket_number:1,customer_phone:"5598987654321",customer_name:"Jacob",
 fulfillment_type:"delivery",address_street:"Rua C",address_number:"33",address_district:"Canaã I/Qd11",
 items,subtotal:14,delivery_fee:5,total:19,payment_method:"PIX",payment_status:"pending",status:"received",...changes
});
const assertEmojiOnlyTitleAndLast=message=>{
 const chunks=message.split("\n\n");
 assert.ok(chunks.length>=3,"message needs separated header, content and closing");
 const details=chunks.slice(1,-1).join("\n\n");
 assert.doesNotMatch(details,/\p{Extended_Pictographic}/u);
 assert.match(chunks[0],/\p{Extended_Pictographic}/u);
 assert.match(chunks.at(-1),/\p{Extended_Pictographic}/u);
};
test("comanda registrada: senha e ID juntos, endereço e pagamento compactos",()=>{
 const text=formatCustomerOrderMessage(order(),{event:"registered",store});
 assert.match(text,/^✅ \*PEDIDO REGISTRADO\*\n\n\*Senha 1\* \| Comanda #67972D/);
 assert.match(text,/Cliente: Jacob\nEntrega: Rua C, 33 · Canaã I\/Qd11/);
 assert.match(text,/\*Total: R\$\s?19,00\* \| PIX pendente/);
 assert.match(text,/Previsão: 30–45 min/);
 assert.doesNotMatch(text,/Resumo do pedido|Coca-Cola/);
 assertEmojiOnlyTitleAndLast(text);
});
test("pedido aceito: detalha cada item, complemento, taxa, endereço e previsão",()=>{
 const text=orderStatusNotice(order({status:"preparing"}),store);
 assert.match(text,/^👨‍🍳 \*PEDIDO ACEITO!\*/);
 assert.match(text,/\*Resumo do pedido\*/);
 assert.match(text,/\*1x Coxinha\*\n   _Frango c\/ Catupiry_ · R\$\s?8,00/);
 assert.match(text,/\*1x Coca-Cola Zero 350ml\* · R\$\s?6,00/);
 assert.match(text,/Itens: R\$\s?14,00 \| Entrega: R\$\s?5,00/);
 assert.match(text,/\*Total: R\$\s?19,00\*/);
 assert.match(text,/Pagamento: PIX pendente/);
 assert.match(text,/Previsão: 30–45 min/);
 assert.match(text,/Tudo certo, Jacob!/);
 assertEmojiOnlyTitleAndLast(text);
 assert.equal(statusNotificationEligible(order({status:"preparing"}),"preparing"),true);
});
test("aceite automático usa o mesmo modelo do status, dados conferidos pela API",()=>{
 const draft={...freshDraft(),name:"Jacob",channel:"delivery",payment:"PIX",
  street:"Rua C",number:"33",district:"Canaã I/Qd11",cart:[]};
 const ctx={store,quote:()=>({items,subtotal:14,fee:5,total:19})};
 const accepted=confirmedOrderMessage(draft,ctx,{
  order_id:"order67972D",order_number:"67972D",ticket_number:1,
  status:"preparing",total:19,estimated_delivery_time:"30–45 min"
 });
 assert.equal(accepted,orderStatusNotice(order({status:"preparing"}),store));
 const registered=confirmedOrderMessage(draft,ctx,{
  order_id:"order67972D",order_number:"67972D",ticket_number:1,
  status:"received",total:19,estimated_delivery_time:"30–45 min"
 });
 assert.match(registered,/PEDIDO REGISTRADO/);
 assert.doesNotMatch(registered,/PEDIDO ACEITO/);
});
test("retirada pronta: itens e total agrupados, sem dados de delivery",()=>{
 const txt=orderStatusNotice(order({fulfillment_type:"pickup",status:"ready",
  delivery_fee:0,total:14,payment_status:"paid"}),store);
 assert.match(txt,/^🛍️ \*PRONTO PARA RETIRADA!\*/);
 assert.match(txt,/Cliente: Jacob/);
 assert.match(txt,/2 itens \| \*Total: R\$\s?14,00\*/);
 assert.match(txt,/Pagamento: PIX confirmado/);
 assert.match(txt,/senha 1 no balcão/);
 assert.doesNotMatch(txt,/Destino:|Previsão:|Entrega:/);
 assertEmojiOnlyTitleAndLast(txt);
});
test("saiu para entrega: destino, total e pagamento na mesma linha",()=>{
 const txt=orderStatusNotice(order({status:"out_for_delivery"}),store);
 assert.match(txt,/^🛵 \*SAIU PARA ENTREGA!\*/);
 assert.match(txt,/Destino: Rua C, 33 · Canaã I\/Qd11/);
 assert.match(txt,/\*Total: R\$\s?19,00\* \| PIX pendente/);
 assert.doesNotMatch(txt,/Resumo do pedido|Frango com Catupiry/);
 assertEmojiOnlyTitleAndLast(txt);
});
test("pronto para despacho nunca manda retirar e não inventa previsão",()=>{
 const txt=orderStatusNotice(order({status:"ready"}));
 assert.match(txt,/^🍽️ \*PEDIDO PRONTO!\*/);
 assert.match(txt,/aguardando a saída para entrega/);
 assert.doesNotMatch(txt,/retirar na loja|Previsão:/);
 assertEmojiOnlyTitleAndLast(txt);
});
test("conferência prévia preserva complemento e apenas o título e encerramento têm emoji",()=>{
 const ctx={store,products,groups:[],categories:[],zones:[]};
 const draft={...freshDraft(),name:"Jacob",channel:"delivery",payment:"PIX",
  street:"Rua C",number:"33",district:"Canaã I/Qd11",
  cart:[{product_id:"co",quantity:1,selections:[]},{product_id:"re",quantity:1,selections:[]}]};
 const txt=presentReview(draft,ctx);
 assert.match(txt,/^🧾 \*Confira seu pedido\*/);
 assert.match(txt,/\*1x Coxinha\* · R\$\s?8,00/);
 assert.match(txt,/\*1x Coca-Cola Zero 350ml\* · R\$\s?6,00/);
 assert.match(txt,/Itens: R\$\s?14,00 \| Entrega: R\$\s?5,00/);
 assert.match(txt,/Pagamento: PIX/);
 assert.match(txt,/\*CONFIRMAR\*/);
 assertEmojiOnlyTitleAndLast(txt);
});
test("sem número de senha ou método não cria informação falsa; cancelamento preservado",()=>{
 const missing=order({status:"ready",ticket_number:null,payment_method:"",items:[],total:null});
 const txt=orderStatusNotice(missing,store);
 assert.match(txt,/Comanda #67972D/);
 assert.doesNotMatch(txt,/Senha 0|R\$\s?0,00|Pagamento:/);
 const cancel=orderStatusNotice(order({status:"cancelled"}),store);
 assert.match(cancel,/^❌ \*PEDIDO CANCELADO\*/);
 assertEmojiOnlyTitleAndLast(cancel);
 assert.equal(orderStatusNotice(order({customer_phone:"invalid",status:"ready"}),store),"");
});

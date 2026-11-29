import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {compactItemLine,compactItemName} from "../base44/functions/nexWhatsAppCommerce/itemDisplay.mjs";
import {orderItemLines} from "../base44/functions/nexWhatsAppCommerce/orderMessageFormat.mjs";
import {nextCommerceTurn,freshDraft,presentReview} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {crossSellSuggestions,crossSellPrompt} from "../base44/functions/nexWhatsAppCommerce/salesPlaybook.mjs";
import {salesPopularity,productSalesCount} from "../base44/functions/nexWhatsAppCommerce/salesPopularity.mjs";
import {customerProfileFromRows} from "../base44/functions/nexWhatsAppCommerce/customerContext.mjs";
import {canNotifyOrderStatus} from "../base44/functions/nexWhatsAppCommerce/statusPermissions.mjs";

const phone="5598987654321";
const fruit=[{id:"bacuri",name:"Bacuri",price:0,active:true}];
const items=[
 {name:"Sucos Naturais",quantity:1,total:10,selected_complements:[
  {group_id:"leite",group_name:"Suco — com ou sem leite",options:[{id:"milk",name:"Com Leite"}]},
  {group_id:"sabor",group_name:"Sucos Naturais — escolha o sabor",options:[{id:"bacuri",name:"Bacuri"}]}
 ]},
 {name:"Coxinha",quantity:1,total:8,selected_complements:[
  {group_id:"cox",group_name:"Sabor da Coxinha",options:[{name:"Frango com Catupiry"}]}
 ]}
];
test("display abrevia c/ e prioriza sabor mesmo quando grupo de leite vem primeiro",()=>{
 assert.equal(compactItemName(items[0]),"Sucos Naturais — Bacuri c/ Leite");
 assert.equal(compactItemLine(items[0],{bullet:true,separator:" — "}),"• *1x Sucos Naturais*\n   _Bacuri c/ Leite_ — R$ 10,00");
 assert.equal(compactItemName(items[1]),"Coxinha — Frango c/ Catupiry");
 assert.match(compactItemName({name:"Coxinha",selected_complements:[
  {group_name:"Sabor da Coxinha",options:[{name:"Carne de sol com Geleia de Pimenta"}]}
 ]}),/Carne de sol c\/ Geleia de Pimenta/);
 assert.deepEqual(orderItemLines(items),[
  "*1x Sucos Naturais*\n   _Bacuri c/ Leite_ · R$ 10,00",
  "*1x Coxinha*\n   _Frango c/ Catupiry_ · R$ 8,00"
 ]);
});
const products=[
 {id:"co",name:"Coxinha",price:8,active:true,available:true,category_id:"s"},
 {id:"su",name:"Sucos Naturais",price:8,active:true,available:true,category_id:"b"},
 {id:"bolo",name:"Bolo de Pote",price:15,active:true,available:true,category_id:"d"},
 {id:"surpresa",name:"Surpresa",price:10,active:true,available:true,category_id:"d"}
];
const groups=[
 {id:"cofl",name:"Sabor da Coxinha",product_ids:["co"],active:true,min_select:1,max_select:1,sort_order:1,
  options:[{id:"fr",name:"Frango com Catupiry",active:true,price:0}]},
 {id:"milk",name:"Suco — com ou sem leite?",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:1,
  options:[{id:"yes",name:"Com Leite",active:true,price:2},{id:"no",name:"Sem leite",active:true,price:0}]},
 {id:"flavor",name:"Sucos Naturais — escolha o sabor",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:2,
  options:fruit}
];
const categories=[{id:"s",name:"Salgados",active:true},{id:"b",name:"Bebidas",active:true},{id:"d",name:"Sobremesas",active:true}];
const zones=[{id:"z1",name:"Canaã I",fee:5,active:true}];
const store={business_vertical:"food",public_slug:"dgustar",display_name:"Dgustar",delivery_fee_mode:"zone",is_open:true,
 accept_delivery:true,accept_pickup:true,payment_methods:["PIX"]};
const savedProfile=customerProfileFromRows(
 [{id:"customer-a",phone,name:"Jacob",store_id:0}],
 phone,zones,
 [{id:"address-a",contact_phone:phone,customer_name:"Jacob",street:"Rua C",number:"33",district:"Canaã I",active:true}]
);
const ctx={store,products,groups,categories,zones,customerProfile:savedProfile,profile:{use_emojis:true}};
const step=(state,text)=>nextCommerceTurn({stage:state.stage,draft:state.draft},text,ctx,"test");
test("coxinha + suco ficam juntos ate pagamento, sem reconfirmar sabores intermediarios",()=>{
 let r=step({stage:"product",draft:freshDraft()},"quero uma coxinha com suco");
 assert.equal(r.stage,"complement");
 assert.equal(r.draft.pending.product_id,"co");
 assert.equal(r.draft.queued_products.length,1);
 r=step(r,"Frango");
 assert.equal(r.stage,"complement");assert.equal(r.draft.pending.product_id,"su");
 assert.equal(r.draft.cart.length,1);
 r=step(r,"Bacuri");
 assert.equal(r.stage,"complement");
 r=step(r,"com leite");
 assert.equal(r.stage,"cart");
 assert.equal(r.draft.cart.length,2);
 assert.match(r.reply,/• \*1x Coxinha\*\n   _Frango c\/ Catupiry_ — R\$\s?8,00/);
 assert.match(r.reply,/• \*1x Sucos Naturais\*\n   _Bacuri c\/ Leite_ — R\$\s?10,00/);
 assert.match(r.reply,/\*Subtotal:\* R\$\s?18,00/);
 assert.doesNotMatch(r.reply,/confirme o sabor|qual suco|qual sabor/i);
});
test("contextual typo cozinha com suco nao esquece coxinha",()=>{
 let r=step({stage:"product",draft:freshDraft()},"quero uma cozinha com suco");
 assert.equal(r.stage,"complement");
 assert.equal(r.draft.pending.product_id,"co");
 assert.deepEqual(r.draft.queued_products.map(x=>x.product_id),["su"]);
});
test("bebe suco e come coxinha: upsell escolhe bolo de pote com preco real",()=>{
 const popularity={...Object.fromEntries([["bolo de pote",24],["surpresa",0]])};
 const context={...ctx,salesPopularity:popularity};
 const draft={...freshDraft(),cart:[
  {product_id:"co",quantity:1,selections:[{group_id:"cofl",option_ids:["fr"]}]},
  {product_id:"su",quantity:1,selections:[{group_id:"flavor",option_ids:["bacuri"]},{group_id:"milk",option_ids:["yes"]}]}
 ]};
 const offer=crossSellSuggestions(draft,context);
 assert.equal(offer.beverage,null);
 assert.equal(offer.dessert.id,"bolo");
 assert.match(crossSellPrompt(offer),/Bolo de Pote.*R\$\s?15,00/);
 assert.match(crossSellPrompt(offer),/me dizer \*não\*/);
 const next=applyAgentAction({previous:{stage:"cart",draft},message:"entrega",
  plan:{intent:"delivery",normalized_utterance:"entrega"},ctx:context,mode:"test"});
 assert.equal(next.stage,"upsell");
 assert.match(next.reply,/Bolo de Pote/);
 assert.equal(next.draft.preferred_channel,"delivery");
 const accepted=applyAgentAction({previous:{stage:"upsell",draft:next.draft},message:"não",
  plan:{intent:"decline",normalized_utterance:"não"},ctx:context,mode:"test"});
 assert.equal(accepted.stage,"zone");
 assert.equal(accepted.draft.awaiting_saved_address,true);
 assert.match(accepted.reply,/Rua C, 33/);
 const reused=applyAgentAction({previous:{stage:"zone",draft:accepted.draft},message:"sim",
  plan:{intent:"chat",normalized_utterance:"sim"},ctx:context,mode:"test"});
 assert.equal(reused.stage,"payment");
 assert.equal(reused.draft.cart.length,2);
 assert.equal(reused.draft.street,"Rua C");
 assert.equal(reused.draft.name,"Jacob");
});
test("revisao usa bloco compacto, total correto e uma unica confirmacao",()=>{
 const draft={...freshDraft(),cart:[
  {product_id:"co",quantity:1,selections:[{group_id:"cofl",option_ids:["fr"]}]},
  {product_id:"su",quantity:1,selections:[{group_id:"flavor",option_ids:["bacuri"]},{group_id:"milk",option_ids:["yes"]}]}
 ],channel:"delivery",zone_id:"z1",district:"Canaã I",street:"Rua C",number:"33",name:"Jacob",payment:"PIX"};
 const txt=presentReview(draft,ctx);
 assert.match(txt,/\*1x Coxinha\*\n   _Frango c\/ Catupiry_ · R\$\s?8,00/);
 assert.match(txt,/\*1x Sucos Naturais\*\n   _Bacuri c\/ Leite_ · R\$\s?10,00/);
 assert.match(txt,/Itens: R\$\s?18,00 \| Entrega: R\$\s?5,00/);
 assert.match(txt,/\*Total: R\$\s?23,00/);
 assert.match(txt,/Entrega: Rua C, 33 · Canaã I/);
 assert.match(txt,/Nome: Jacob/);
 assert.equal((txt.match(/CONFIRMAR/g)||[]).length,1);
});
test("pedido anterior do mesmo telefone recupera endereco; telefones ou nomes conflitantes nao vazam",()=>{
 const native={id:"order-1",customer_phone:phone,customer_name:"Jacob",fulfillment_type:"delivery",status:"preparing",
  address_street:"Rua C",address_number:"33",address_district:"Canaã I",created_date:"2026-11-18T14:00:00Z"};
 const p=customerProfileFromRows([],phone,zones,[],[native]);
 assert.equal(p.recognized,true);
 assert.equal(p.name,"Jacob");
 assert.equal(p.address?.street,"Rua C");
 assert.equal(p.address?.number,"33");
 assert.equal(customerProfileFromRows([],phone,zones,[],[{...native,customer_phone:"5598999999999"}]).recognized,false);
 const mixed=customerProfileFromRows([],phone,zones,[],[native,{...native,id:"order-2",customer_name:"Outra Pessoa"}]);
 assert.equal(mixed.address,null);assert.equal(mixed.ambiguous,true);
});
test("historico de vendas inclui apenas pedidos comprovados e ignora cancelados",()=>{
 const popularity=salesPopularity({
  instaOrders:[{order_id:"A",status:2,sale_value:15},{order_id:"B",status:4,sale_value:20}],
  orderItems:[{order_id:"A",description:"Bolo de Pote",quantity:3},{order_id:"B",description:"Surpresa",quantity:80}],
  nativeOrders:[{status:"preparing",items:[{name:"Bolo de Pote",quantity:1}]},
    {status:"cancelled",items:[{name:"Surpresa",quantity:99}]}]
 });
 assert.equal(productSalesCount(products[2],popularity),4);
 assert.equal(productSalesCount(products[3],popularity),0);
});
test("notificacao respeita permissao da empresa e transicao",async()=>{
 const svc={asServiceRole:{entities:{
  TenantMembership:{filter:async(q)=>{
   assert.equal(q.user_email,"team@example.com");
   return {items:[{organization_id:"tenant-a",user_email:"team@example.com",active:true,access_role:"staff",can_operate_kitchen:true,can_cancel_orders:false}]};
  }},
  Tenant:{filter:async(q)=>{assert.equal(q.organization_id,"tenant-a");return {items:[{organization_id:"tenant-a",active:true}]};}}
 }}};
 const user={role:"user",email:"team@example.com"};
 assert.equal(await canNotifyOrderStatus(svc,user,"tenant-a","preparing"),true);
 assert.equal(await canNotifyOrderStatus(svc,user,"tenant-a","cancelled"),false);
 assert.equal(await canNotifyOrderStatus(svc,{role:"admin"},"tenant-a","preparing"),true);
 assert.equal(await canNotifyOrderStatus(svc,null,"tenant-a","preparing"),false);
 assert.equal(await canNotifyOrderStatus(svc,user,"","preparing"),false);
 const kitchen=fs.readFileSync("base44/functions/manageKitchen/entry.ts","utf8");
 const board=fs.readFileSync("base44/functions/manageBoardOrder/entry.ts","utf8");
 assert.match(kitchen,/order_status_notification/);
 assert.match(kitchen,/updated\.updated !== 1/);
 assert.match(board,/order_status_notification/);
 assert.match(board,/notification_status/);
});

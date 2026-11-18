import test from "node:test";
import assert from "node:assert/strict";
import {nextCommerceTurn,freshDraft,quoteDraft,presentGroup} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {
 customerProfileFromRows,selectSavedAddress,savedAddressQuestion,loadVerifiedCustomerProfile
} from "../base44/functions/nexWhatsAppCommerce/customerContext.mjs";
import {saveConfirmedCustomer} from "../base44/functions/nexWhatsAppCommerce/customerMemoryWrites.mjs";

const phone="5598987654321",org="tenant-a";
const zones=[{id:"canaa",name:"Canaã I",fee:5,active:true},{id:"centro",name:"Centro",fee:3,active:true}];
const ctx={
 store:{id:"profile-1",organization_id:org,public_slug:"dgustar",business_vertical:"food",
  delivery_fee_mode:"zone",payment_methods:["PIX"],accept_delivery:true,accept_pickup:true,is_open:true},
 products:[
  {id:"co",name:"Coxinha",price:8,active:true,available:true},
  {id:"su",name:"Suco Natural",price:7,active:true,available:true}
 ],categories:[],zones,profile:{tone:"professional",use_emojis:true},
 groups:[
  {id:"co-s",name:"Sabor da coxinha",product_ids:["co"],active:true,min_select:1,max_select:1,sort_order:1,
   options:[{id:"f",name:"Frango com Catupiry",price:0,active:true},{id:"c",name:"Carne de sol",price:2,active:true,paused_until:"2099-12-01T00:00:00Z"}]},
  // Deliberately reversed: milk must wait until the flavor is chosen.
  {id:"su-m",name:"Com ou sem leite",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:1,
   options:[{id:"l",name:"Com leite",active:true,price:0},{id:"n",name:"Sem leite",active:true,price:0}]},
  {id:"su-s",name:"Sabores do suco",product_ids:["su"],active:true,min_select:1,max_select:1,sort_order:9,
   options:[{id:"g",name:"Goiaba",active:true,price:0},{id:"a",name:"Acerola",active:true,price:0},
    {id:"p",name:"Maracujá",active:true,price:2,paused_until:"2099-12-01T00:00:00Z"}]}
 ]};
const go=(stage,draft,message,context=ctx)=>nextCommerceTurn({stage,draft},message,context,"test");

test("coxinha -> suco -> leite sao tres perguntas sequenciais, sem opcoes pausadas",()=>{
 let r=go("product",freshDraft(),"quero coxinha e suco");
 assert.equal(r.stage,"complement");
 assert.match(r.reply,/Sabor de Coxinha/);
 assert.match(r.reply,/Frango com Catupiry/);
 assert.doesNotMatch(r.reply,/Carne de sol|Suco Natural|Com leite/);
 const q1=r.reply;
 r=go(r.stage,r.draft,"frango");
 assert.equal(r.stage,"complement");
 assert.match(r.reply,/Sabor de Suco Natural/);
 assert.match(r.reply,/Goiaba|Acerola/);
 assert.doesNotMatch(r.reply,/Maracujá|Com leite|Sem leite/);
 r=go(r.stage,r.draft,"goiaba");
 assert.equal(r.stage,"complement");
 assert.match(r.reply,/^Qual preparo do seu suco\?\n\n\*C\/ Leite\*\n\*S\/ Leite\*$/);
 assert.doesNotMatch(r.reply,/Preparo de Suco Natural/);
 assert.doesNotMatch(r.reply,/Goiaba|Acerola|Frango/);
 r=go(r.stage,r.draft,"sem leite");
 assert.equal(r.stage,"cart");
 assert.equal(r.draft.cart.length,2);
 assert.deepEqual(r.draft.cart[0].selections[0].option_ids,["f"]);
 assert.deepEqual(r.draft.cart[1].selections.map(s=>s.option_ids[0]),["g","n"]);
 assert.equal(quoteDraft(r.draft,ctx).subtotal,15);
 assert.equal((q1.match(/\?/g)||[]).length,1);
});
test("pergunta de leite não repete título e informa acréscimo cadastrado",()=>{
 const milk={
  name:"Preparo de Sucos Naturais",active:true,min_select:1,max_select:1,
  options:[{id:"a",name:"Com leite",active:true,price:2},
   {id:"b",name:"Sem leite",active:true,price:0}]
 };
 const original=JSON.stringify(milk);
 const question=presentGroup(milk,{use_emojis:false},"","Sucos Naturais");
 assert.match(question,/^Qual preparo do seu suco\?\n\n\*C\/ Leite\* \(\+R\$\s?2,00\)\n\*S\/ Leite\*$/);
 assert.doesNotMatch(question,/Preparo de Sucos Naturais/);
 assert.equal(JSON.stringify(milk),original);
});

test("ponto da carne: uma pergunta simples, opções reais, sem título e sem pausados",()=>{
 const group={name:"Ponto da carne",min_select:1,max_select:1,active:true,
  options:[{id:"a",name:"Mal passada",price:0,active:true},
   {id:"b",name:"Ao ponto",price:0,active:true},
   {id:"c",name:"Bem passada",price:0,active:true},
   {id:"d",name:"Defumada",price:0,active:true,paused_until:"2099-01-01T00:00:00Z"}]
 };
 const question=presentGroup(group,{use_emojis:false},"","Hambúrguer");
 assert.match(question,/^Qual é o ponto da carne\?/);
 assert.match(question,/1\. \*Mal passada\*/);
 assert.match(question,/2\. \*Ao ponto\*/);
 assert.match(question,/3\. \*Bem passada\*/);
 assert.doesNotMatch(question,/Defumada|\*Ponto da carne\*/);
});
test("respeita duas escolhas explicitas na mesma resposta sem repetir leite",()=>{
 let r=go("product",freshDraft(),"quero coxinha e suco");
 r=go(r.stage,r.draft,"frango");
 r=go(r.stage,r.draft,"goiaba sem leite");
 assert.equal(r.stage,"cart");
 assert.equal(r.draft.cart.length,2);
});
test("perfil mostra dois enderecos verificados, sem selecionar um por conta propria",()=>{
 const rows=[{id:"customer-1",store_id:10,phone,name:"Jacob",street:"Rua C",number:"33",district:"Canaã I"}];
 const extra=[{id:"address-2",contact_phone:phone,customer_name:"Jacob",street:"Rua da Liberdade",number:"120",district:"Centro",active:true}];
 const p=customerProfileFromRows(rows,phone,zones,extra);
 assert.equal(p.recognized,true);
 assert.equal(p.ambiguous,true);
 assert.equal(p.address,null);
 assert.equal(p.addresses.length,2);
 assert.match(savedAddressQuestion(p),/1\..*Centro|1\..*Canaã/);
 assert.equal(selectSavedAddress(p,"sim"),null);
 assert.equal(selectSavedAddress(p,"3"),null);
 assert.equal(selectSavedAddress(p,"Centro").district,"Centro");
 assert.equal(selectSavedAddress(p,"2").choice,undefined);
 const foreign=customerProfileFromRows(rows,"5598999999999",zones,extra);
 assert.equal(foreign.recognized,false);
});
test("carrinho preservado: escolhe endereco existente e pede apenas pagamento",()=>{
 const rows=[{id:"customer-1",store_id:10,phone,name:"Jacob",street:"Rua C",number:"33",district:"Canaã I"}];
 const extra=[{id:"address-2",contact_phone:phone,customer_name:"Jacob",street:"Rua da Liberdade",number:"120",district:"Centro",active:true}];
 const customerProfile=customerProfileFromRows(rows,phone,zones,extra);
 const context={...ctx,customerProfile};
 const draft={...freshDraft(),cart:[{product_id:"co",quantity:1,selections:[{group_id:"co-s",option_ids:["f"]}]}],checkout_started:true,upsell_shown:true};
 const first=applyAgentAction({previous:{stage:"channel",draft},message:"entrega",plan:{intent:"delivery"},ctx:context,mode:"test"});
 assert.equal(first.stage,"zone");
 assert.equal(first.draft.awaiting_saved_address,true);
 assert.match(first.reply,/Endereços cadastrados/);
 const chosen=applyAgentAction({previous:{stage:first.stage,draft:first.draft},message:"Centro",plan:{intent:"chat"},ctx:context,mode:"test"});
 assert.equal(chosen.stage,"payment");
 assert.equal(chosen.draft.district,"Centro");
 assert.equal(chosen.draft.street,"Rua da Liberdade");
 assert.equal(chosen.draft.number,"120");
 assert.equal(chosen.draft.name,"Jacob");
 assert.equal(chosen.draft.cart.length,1);
});
test("novo endereco troca bairro sem reaproveitar rua/número antigos",()=>{
 const rows=[{id:"customer-1",store_id:10,phone,name:"Jacob",street:"Rua C",number:"33",district:"Canaã I"}];
 const context={...ctx,customerProfile:customerProfileFromRows(rows,phone,zones)};
 const draft={...freshDraft(),channel:"delivery",cart:[{product_id:"co",quantity:1,selections:[{group_id:"co-s",option_ids:["f"]}]}],
  saved_address_offered:true,awaiting_saved_address:true,street:"Rua C",number:"33",zone_id:"canaa",district:"Canaã I"};
 const result=applyAgentAction({previous:{stage:"zone",draft},message:"novo endereço",plan:{intent:"chat"},ctx:context,mode:"test"});
 assert.equal(result.stage,"zone");
 assert.equal(result.draft.street,"");
 assert.equal(result.draft.number,"");
 assert.equal(result.draft.zone_id,"");
});
test("consulta clientes e enderecos filtra ambos por organizacao e numero do WhatsApp",async()=>{
 const customer={filter:async(q)=>{assert.equal(q.organization_id,org);assert.ok(q.phone.$in.includes(phone));return {items:[]};}};
 const address={filter:async(q)=>{assert.equal(q.organization_id,org);assert.ok(q.contact_phone.$in.includes(phone));return {items:[]};}};
 const found=await loadVerifiedCustomerProfile(customer,org,phone,zones,address);
 assert.equal(found.recognized,false);
});
test("cliente e endereco sao salvos so apos pedido valido, sem duplicar o endereco usado",async()=>{
 const customers=[],addresses=[];
 const saved=[];
 const svc={
  Customer:{
   filter:async q=>({items:customers.filter(x=>x.organization_id===q.organization_id &&
    (q.external_key?x.external_key===q.external_key:q.phone.$in.includes(x.phone)))}),
   create:async payload=>{const r={id:"customer-1",...payload};customers.push(r);return r;},
   updateMany:async (q,update)=>{const c=customers.find(x=>x.id===q.id);if(c)Object.assign(c,update.$set);return {updated:c?1:0};}
  },
  CustomerAddress:{
   filter:async q=>({items:addresses.filter(x=>x.organization_id===q.organization_id&&
    q.contact_phone===x.contact_phone&&q.address_key===x.address_key)}),
   create:async payload=>{const r={id:"address-"+(addresses.length+1),...payload};addresses.push(r);return r;},
   updateMany:async (q,u)=>{const a=addresses.find(x=>x.id===q.id);Object.assign(a,u.$set);return {updated:1};}
  }
 };
 const draft={name:"Jacob",channel:"delivery",zone_id:"canaa",street:"Rua C",number:"33",district:"Canaã I"};
 let r=await saveConfirmedCustomer({svc,organizationId:org,phone,draft,store:{id:"store-1"},orderId:"order-1"});
 assert.equal(r.saved,true);assert.equal(customers.length,1);assert.equal(addresses.length,1);
 r=await saveConfirmedCustomer({svc,organizationId:org,phone,draft,store:{id:"store-1"},orderId:"order-1"});
 assert.equal(r.saved,true);assert.equal(addresses.length,1);
 await saveConfirmedCustomer({svc,organizationId:org,phone,draft:{...draft,street:"Rua Nova",number:"77",district:"Centro",zone_id:"centro"},store:{id:"store-1"},orderId:"order-2"});
 assert.equal(addresses.length,2);assert.equal(customers.length,1);
 assert.equal(addresses[1].customer_id,"customer-1");
 const invalid=await saveConfirmedCustomer({svc,organizationId:org,phone:"",draft,orderId:"order-3"});
 assert.equal(invalid.saved,false);
 const conflict=await saveConfirmedCustomer({svc,organizationId:org,phone,draft:{...draft,name:"Outra Pessoa"},orderId:"order-4"});
 assert.equal(conflict.reason,"NAME_CONFIRMATION_REQUIRED");
 assert.equal(addresses.length,2);
});

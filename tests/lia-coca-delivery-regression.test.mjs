import test from "node:test";
import assert from "node:assert/strict";
import {findDetailedRequestedProducts} from "../base44/functions/nexWhatsAppCommerce/conversationIntent.mjs";
import {colaVariant,colaQuestion,verifiedCanProduct} from "../base44/functions/nexWhatsAppCommerce/beverageCatalogAlias.mjs";
import {applyAgentAction,safeAgentReply} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {nextCommerceTurn,freshDraft,quoteDraft,presentReview} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {retryNonCheckoutSessionConflict} from "../base44/functions/nexWhatsAppCommerce/sessionConflictRetry.mjs";
import {canonicalZoneName,matchRegisteredDeliveryZone} from "../base44/functions/nexWhatsAppCommerce/deliveryZoneNames.mjs";
import fs from "node:fs";

const products=[
 {id:"co",name:"Coxinha",price:8,active:true,available:true,sort_order:1},
 {id:"refri",name:"Refri Lata 350ml",price:6,active:true,available:true,sort_order:3},
 {id:"suco",name:"Sucos Naturais",price:8,active:true,available:true,sort_order:4},
];
const cokeGroup={id:"refrigerante-opcoes",name:"Refri Lata — escolha o sabor",product_ids:["refri"],active:true,
 min_select:1,max_select:1,sort_order:2,options:[
 {id:"cola-normal",name:"Coca-Cola 350ml",price:0,active:true},
 {id:"cola-zero",name:"Coca-Cola Zero 350ml",price:0,active:true},
 {id:"guarana",name:"Guaraná Jesus 350ml",price:0,active:true}
 ]};
const ctx={
 products,categories:[],groups:[
 {id:"coxinha-sabor",name:"Escolha qual o sabor da coxinha",product_ids:["co"],active:true,min_select:1,max_select:1,sort_order:1,
 options:[{id:"carne",name:"Carne de sol com geleia de pimenta",active:true,price:3},
  {id:"frango",name:"Frango com Catupiry",price:0,active:true}]},
 cokeGroup],
 zones:[{id:"zone1",name:"Canaã I",fee:5,active:true},{id:"zone2",name:"Canaã II",fee:5,active:true}],
 store:{organization_id:"t1",display_name:"Dgustar",public_slug:"dgustar",business_vertical:"food",
  is_open:true,accept_delivery:true,accept_pickup:true,delivery_fee_mode:"zone",payment_methods:["PIX","Dinheiro"]},
 profile:{display_name:"Lia",tone:"professional",use_emojis:true}
};
const step=(prev,msg,intent="chat",mode="test")=>applyAgentAction({previous:prev,message:msg,
 plan:{intent,normalized_utterance:msg},ctx,mode});
const state=r=>({stage:r.stage,draft:r.draft});
const coxinhaItem={product_id:"co",quantity:1,selections:[{group_id:"coxinha-sabor",option_ids:["carne"]}]};
const fullDelivery=()=>({...freshDraft(),cart:[structuredClone(coxinhaItem)],
 channel:"delivery",zone_id:"zone1",district:"Canaã I",street:"Rua C",number:"11",
 name:"Jacob",payment:"PIX",upsell_shown:true,checkout_started:true});
test("catálogo real: coca lata é Refri Lata e não item inventado",()=>{
 assert.equal(verifiedCanProduct(products,ctx.groups)?.id,"refri");
 assert.deepEqual(findDetailedRequestedProducts(
  "quero uma coxinha de carne de sol e uma coca lata",products,ctx.groups)
  .map(x=>({id:x.product_id,qty:x.quantity})),[
   {id:"co",qty:1},{id:"refri",qty:1}
  ]);
 assert.deepEqual(findDetailedRequestedProducts("eu tinha pedido a coca",products,ctx.groups).map(x=>x.product_id),["refri"]);
 assert.deepEqual(findDetailedRequestedProducts("quero uma coca zero lata",products,ctx.groups).map(x=>x.product_id),["refri"]);
 assert.match(colaQuestion(cokeGroup,"coca lata"),/Coca-Cola normal.*Coca-Cola Zero/);
 assert.doesNotMatch(colaQuestion(cokeGroup,"coca lata"),/Guaran[aá]/);
 assert.equal(colaVariant(cokeGroup,"coca normal")?.id,"cola-normal");
 assert.equal(colaVariant(cokeGroup,"coca zero")?.id,"cola-zero");
 assert.equal(colaVariant(cokeGroup,"coca lata")?.ambiguous,true);
});
test("frase única com Coxinha de carne de sol + Coca não perde bebida",()=>{
 let r=step({stage:"product",draft:freshDraft()},"quero uma coxinha de carne de sol e uma coca lata","chat");
 assert.equal(r.stage,"complement");
 assert.deepEqual(r.draft.cart.map(x=>x.product_id),["co"]);
 assert.equal(r.draft.cart[0].selections[0].option_ids[0],"carne");
 assert.equal(r.draft.pending.product_id,"refri");
 assert.match(r.reply,/Coca-Cola normal/);
 assert.match(r.reply,/Coca-Cola Zero/);
 assert.doesNotMatch(r.reply,/Guaran[aá] Jesus/);
 assert.deepEqual(r.draft.requested_product_ids,["co","refri"]);
 r=step(state(r),"coca zero","chat");
 assert.equal(r.stage,"cart");
 assert.equal(r.draft.cart.length,2);
 assert.deepEqual(r.draft.cart.map(x=>x.product_id),["co","refri"]);
 assert.equal(r.draft.cart[1].selections[0].option_ids[0],"cola-zero");
 assert.equal(quoteDraft(r.draft,ctx).subtotal,17);
 assert.equal(r.draft.requested_product_ids.length,2);
});
test("Coca-Cola normal é respondida sem precisar repetir a pergunta",()=>{
 let r=step({stage:"product",draft:freshDraft()},"quero uma coca lata","add_items");
 assert.equal(r.stage,"complement");
 r=step(state(r),"normal","chat");
 assert.equal(r.stage,"cart");
 assert.equal(r.draft.cart[0].selections[0].option_ids[0],"cola-normal");
});
test("correção 'eu tinha pedido a coca' em revisão preserva entrega e exige variante",()=>{
 let r=step({stage:"review",draft:fullDelivery()},"eu tinha pedido a coca","chat");
 assert.equal(r.stage,"complement");
 assert.equal(r.draft.pending.product_id,"refri");
 assert.equal(r.draft.cart[0].product_id,"co");
 assert.equal(r.draft.name,"Jacob");
 assert.equal(r.draft.payment,"PIX");
 assert.equal(r.draft.channel,"delivery");
 assert.equal(r.draft.district,"Canaã I");
 assert.match(r.reply,/Coca-Cola normal.*Coca-Cola Zero/);
 r=step(state(r),"normal","chat");
 assert.equal(r.stage,"review");
 assert.deepEqual(r.draft.cart.map(x=>x.product_id),["co","refri"]);
 assert.equal(quoteDraft(r.draft,ctx).subtotal,17);
 assert.equal(quoteDraft(r.draft,ctx).fee,5);
 assert.equal(quoteDraft(r.draft,ctx).total,22);
 assert.match(r.reply,/\*Total: R\$\s*22,00\*/);
 assert.match(r.reply,/Rua C.*11/);
 const confirmed=step(state(r),"confirmar","confirm","live");
 assert.equal(confirmed.shouldCreate,true);
 assert.equal(confirmed.request.items.length,2);
 assert.equal(confirmed.request.fulfillment_type,"delivery");
 assert.equal(confirmed.request.expected_total,22);
});
test("nunca confirma uma comanda incompleta com bebida explicitamente solicitada",()=>{
 const d=fullDelivery();
 d.requested_product_ids=["co","refri"];
 const r=step({stage:"review",draft:d},"confirmar","confirm","live");
 assert.equal(r.shouldCreate,false);
 assert.equal(r.stage,"complement");
 assert.equal(r.draft.pending.product_id,"refri");
 assert.match(r.reply,/normal.*Zero/i);
});
test("modelo não pode dizer que adicionou Coca se o produto não está no carrinho",()=>{
 const draft=fullDelivery();
 const result={stage:"channel",draft,reply:"Anotado"};
 assert.equal(safeAgentReply("Incluí a coca lata no pedido! 😊",result,ctx),"");
});
test("mensagens de endereço e nome enviadas rapidamente em qualquer ordem",()=>{
 const draft={...fullDelivery(),street:"",number:"",name:"",payment:""};
 let r=step({stage:"address",draft},"Jacob","chat");
 assert.equal(r.stage,"address");
 assert.equal(r.draft.name,"Jacob");
 assert.equal(r.draft.street,"");
 r=step(state(r),"Rua C, 11","address");
 assert.equal(r.stage,"payment");
 assert.equal(r.draft.name,"Jacob");
 assert.equal(r.draft.street,"Rua C");
 assert.equal(r.draft.number,"11");
 r=step(state(r),"pix","payment");
 assert.equal(r.stage,"review");
 assert.equal(r.draft.name,"Jacob");
 assert.equal(r.draft.payment,"PIX");
 const reverseFirst=step({stage:"address",draft},"Rua C, 11","address");
 assert.equal(reverseFirst.stage,"name");
 const reverseName=step(state(reverseFirst),"Jacob","chat");
 assert.equal(reverseName.stage,"payment");
 assert.equal(reverseName.draft.name,"Jacob");
});
test("retry somente para conflito entre mensagens, nunca para confirmação do pedido",async()=>{
 let count=0;
 const ok=await retryNonCheckoutSessionConflict(async()=>{
  count++;if(count===1)throw Error("SESSION_VERSION_CONFLICT");
  return {stage:"payment"};
 },{message:"Jacob",maxRetries:1});
 assert.deepEqual(ok,{stage:"payment"});
 assert.equal(count,2);
 let approvals=0;
 await assert.rejects(()=>retryNonCheckoutSessionConflict(async()=>{
  approvals++;throw Error("SESSION_VERSION_CONFLICT");
 },{message:"confirmar",maxRetries:2}),/SESSION_VERSION_CONFLICT/);
 assert.equal(approvals,1);
});
test("repetição de CONFIRMAR compartilha a chave idempotente da revisão salva",()=>{
 const draft=fullDelivery();
 const r=step({stage:"cart",draft},"confirma","chat");
 assert.equal(r.stage,"review");
 assert.ok(r.draft.request_id);
 const a=step(state(r),"confirmar","confirm","live");
 const b=step(state(r),"confirmar","confirm","live");
 assert.equal(a.shouldCreate,true);
 assert.equal(b.shouldCreate,true);
 assert.equal(a.request.client_request_id,b.request.client_request_id);
 const entry=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 assert.match(entry,/retryNonCheckoutSessionConflict/);
 assert.match(entry,/stableCheckoutRequestId/);
});

test("resposta curta 'coca lata' adiciona ao pedido mesmo com intenção chat equivocada",()=>{
 const draft={...freshDraft(),cart:[structuredClone(coxinhaItem)]};
 const r=step({stage:"cart",draft},"coca lata","chat");
 assert.equal(r.stage,"complement");
 assert.equal(r.draft.pending.product_id,"refri");
 assert.match(r.reply,/normal.*Zero/);
});
test("entrega recebe rua antes do bairro e prossegue sem repetir dados",()=>{
 const draft={...freshDraft(),cart:[structuredClone(coxinhaItem)],
  channel:"delivery",upsell_shown:true,checkout_started:true};
 let r=step({stage:"zone",draft},"Rua C, 11","chat");
 assert.equal(r.stage,"zone");
 assert.equal(r.draft.street,"Rua C");
 assert.equal(r.draft.number,"11");
 r=step(state(r),"Canaã I","chat");
 assert.equal(r.stage,"name");
 assert.equal(r.draft.zone_id,"zone1");
 assert.equal(r.draft.district,"Canaã I");
 assert.equal(r.draft.street,"Rua C");
 r=step(state(r),"Jacob","chat");
 assert.equal(r.stage,"payment");
 r=step(state(r),"Pix","chat");
 assert.equal(r.stage,"review");
 assert.equal(r.draft.street,"Rua C");
 assert.equal(r.draft.name,"Jacob");
 assert.equal(r.draft.payment,"PIX");
});
test("variante e bairro ambíguos não são presumidos mesmo quando o modelo escolhe chat",()=>{
 const d={...freshDraft(),cart:[structuredClone(coxinhaItem)],channel:"delivery"};
 let r=step({stage:"zone",draft:d},"Canaa","chat");
 assert.equal(r.stage,"zone");
 assert.match(r.reply,/Canaã I/);
 assert.match(r.reply,/Canaã II/);
 r=step(state(r),"Canaã II","chat");
 assert.equal(r.stage,"address");
 assert.equal(r.draft.zone_id,"zone2");
 let cola=step({stage:"product",draft:freshDraft()},"quero coca lata","chat");
 assert.equal(cola.stage,"complement");
 cola=step(state(cola),"coca","chat");
 assert.equal(cola.stage,"complement");
 assert.match(cola.reply,/normal.*Zero/i);
});

test("numerais romanos equivalem aos arábicos nos nomes de zonas cadastradas",()=>{
 const zones=Array.from({length:10},(_,i)=>({id:"z"+(i+1),name:"Canaã "+["I","II","III","IV","V","VI","VII","VIII","IX","X"][i],fee:10+i}));
 for(const [roman,arabic] of [["I",1],["II",2],["III",3],["IV",4],["V",5],["VI",6],["VII",7],["VIII",8],["IX",9],["X",10]]){
  assert.equal(matchRegisteredDeliveryZone("Canaã "+roman,zones)?.id,"z"+arabic);
  assert.equal(matchRegisteredDeliveryZone("Canaa "+arabic,zones)?.id,"z"+arabic);
 }
 assert.equal(matchRegisteredDeliveryZone("Canaã primeiro",zones)?.id,"z1");
 assert.equal(matchRegisteredDeliveryZone("bairro Canaã segundo",zones)?.id,"z2");
 assert.equal(matchRegisteredDeliveryZone("Canaa 02",zones)?.id,"z2");
 assert.equal(canonicalZoneName("Canaã II"),canonicalZoneName("Canaã 2"));
 assert.equal(matchRegisteredDeliveryZone("i",zones)?.id,"z1");
 assert.equal(matchRegisteredDeliveryZone("ii",zones)?.id,"z2");
 assert.equal(matchRegisteredDeliveryZone("Canaã",zones),null);
 assert.equal(matchRegisteredDeliveryZone("Canaã I ou Canaã II",zones),null);
 assert.equal(matchRegisteredDeliveryZone("Canaã XI",zones),null);
 assert.equal(matchRegisteredDeliveryZone("Canaã 11",zones),null);
 assert.equal(matchRegisteredDeliveryZone("mensagem qualquer",zones),null);
 assert.equal(matchRegisteredDeliveryZone("i",[{id:"a",name:"Canaã I"},{id:"b",name:"Centro I"}]),null);
});
test("Lia aceita Canaã I ou Canaã 1 sem inventar taxa ou trocar o bairro",()=>{
 const make=()=>({...freshDraft(),cart:[structuredClone(coxinhaItem)],
  channel:"delivery",upsell_shown:true,checkout_started:true});
 for(const [input,expected] of [["Canaã 1","zone1"],["Canaa I","zone1"],["canaa primeiro","zone1"],
  ["Canaã II","zone2"],["Canaa 2","zone2"],["bairro canaa ii","zone2"],["ii","zone2"]]){
  const r=step({stage:"zone",draft:make()},input,"chat");
  assert.equal(r.stage,"address",input);
  assert.equal(r.draft.zone_id,expected,input);
  assert.equal(r.draft.district,expected==="zone1"?"Canaã I":"Canaã II",input);
  assert.equal(r.shouldCreate,false,input);
 }
 for(const input of ["Canaa","Canaã 3","Canaã I ou Canaã II","mensagem qualquer"]){
  const r=step({stage:"zone",draft:make()},input,"chat");
  assert.equal(r.stage,"zone",input);
  assert.equal(r.draft.zone_id,"",input);
  assert.equal(r.shouldCreate,false,input);
 }
});

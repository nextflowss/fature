import test from "node:test";
import assert from "node:assert/strict";
import {freshDraft,nextCommerceTurn,quoteDraft,isVerifiedPendingSelection} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {defaultJuicePreparation,summarizeJuiceChoices} from "../base44/functions/nexWhatsAppCommerce/juicePreparationLearning.mjs";
import {priceCart} from "../base44/functions/nexWhatsAppCommerce/pricing.mjs";

const products=[
 {id:"cox",name:"Coxinha",price:8,active:true,available:true},
 {id:"juice",name:"Sucos Naturais",price:8,active:true,available:true}
];
const groups=[
 {id:"co-s",name:"Sabor da coxinha",product_ids:["cox"],min_select:1,max_select:1,active:true,sort_order:1,
  options:[{id:"f",name:"Frango com Catupiry",price:0,active:true},
   {id:"c",name:"Carne de sol com geleia de pimenta",price:3,active:true}]},
 {id:"su-m",name:"Suco — com ou sem leite?",product_ids:["juice"],min_select:1,max_select:1,active:true,sort_order:1,
  options:[{id:"milk",name:"Com Leite",price:2,active:true},{id:"no",name:"Sem leite",price:0,active:true}]},
 {id:"su-s",name:"Sucos Naturais — escolha o sabor",product_ids:["juice"],min_select:1,max_select:1,active:true,sort_order:9,
  options:[
   {id:"ab",name:"Abacaxi",price:0,active:true},
   {id:"ac",name:"Acerola",price:0,active:true},
   {id:"ba",name:"Bacuri",price:0,active:true},
   {id:"ca",name:"Cajá",price:0,active:true},
   {id:"go",name:"Goiaba",price:0,active:true},
   {id:"ma",name:"Maracujá",price:0,active:true},
   {id:"paused",name:"Sabor pausado",price:0,active:true,paused_until:"2099-01-01T00:00:00Z"}
  ]}
];
const store={organization_id:"nextflows",display_name:"Dgustar VG",public_slug:"dgustar",
 business_vertical:"food",accept_delivery:true,accept_pickup:true,
 payment_methods:["PIX"],delivery_fee_mode:"fixed",delivery_fee_default:5};
const ctx={store,products,groups,profile:{tone:"professional",use_emojis:true},categories:[],zones:[]};
const sent=(p,msg,context=ctx)=>nextCommerceTurn({stage:p.stage,draft:p.draft},msg,context,"test");
const engine=(previous,message,context=ctx)=>runAgentTurn({
 ctx:context,previous,message,mode:"test",key:"",fetchImpl:async()=>{throw Error("Do not call AI for verified choices");}
});

test("Sofia presents separate numbered options and never repeats recorded flavor or milk choice",async()=>{
 let step=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero uma coxinha com suco",ctx,"test");
 assert.equal(step.stage,"complement");
 assert.match(step.reply,/\*Sabor de Coxinha\*\n\n1\./);
 assert.doesNotMatch(step.reply,/Bacuri/);
 assert.equal(isVerifiedPendingSelection(step.stage,step.draft,"frango",ctx),true);
 let next=(await engine(step,"frango")).result;
 assert.equal(next.stage,"complement");
 assert.match(next.reply,/\*Sabor de Sucos Naturais\*\n\n1\. \*Abacaxi\*\n2\. \*Acerola\*/);
 assert.doesNotMatch(next.reply,/Sabor pausado|Com leite ou sem leite/);
 assert.equal(next.draft.cart.length,1);
 assert.equal(next.draft.pending.product_id,"juice");
 next=(await engine(next,"Bacuri")).result;
 assert.equal(next.stage,"complement");
 assert.match(next.reply,/^Qual preparo do seu suco\?\n\n\*C\/ Leite\* \(\+R\$\s?2,00\)\n\*S\/ Leite\*$/);
 assert.doesNotMatch(next.reply,/Preparo de Sucos Naturais/);
 assert.doesNotMatch(next.reply,/Qual sabor|reconfirme|confirme o suco/i);
 assert.deepEqual(next.draft.pending.selections.map(s=>s.option_ids[0]),["ba"]);
 next=(await engine(next,"com leite")).result;
 assert.equal(next.stage,"cart");
 assert.equal(next.draft.cart.length,2);
 assert.deepEqual(next.draft.cart[1].selections.map(s=>s.option_ids[0]),["ba","milk"]);
 assert.doesNotMatch(next.reply,/confirme (o sabor|qual suco|com leite)/i);
 assert.equal(quoteDraft({...next.draft,channel:"pickup"},ctx).subtotal,18);
});
test("original AI intent cannot override a verified milk choice",()=>{
 const start=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero um suco",ctx,"test");
 const chosen=sent(start,"goiaba");
 const next=applyAgentAction({previous:{stage:chosen.stage,draft:chosen.draft},message:"com leite",
  plan:{intent:"confirm",normalized_utterance:"com leite"},ctx,mode:"test"});
 assert.equal(next.stage,"cart");
 assert.deepEqual(next.draft.cart[0].selections.map(s=>s.option_ids[0]),["go","milk"]);
});
test("R$ 2 belongs to milk preparation; Bacuri and Maracujá alone have no surcharge",()=>{
 const option=(flavor,milk)=>priceCart([{product_id:"juice",quantity:1,selections:[
  {group_id:"su-s",option_ids:[flavor]},{group_id:"su-m",option_ids:[milk]}
 ]}],products,groups).subtotal;
 for(const flavor of ["ba","ma","go","ac","ca"]){
  assert.equal(option(flavor,"no"),8,flavor+" without milk");
  assert.equal(option(flavor,"milk"),10,flavor+" with milk");
 }
 assert.equal(priceCart([{product_id:"cox",quantity:1,selections:[{group_id:"co-s",option_ids:["c"]}]}],products,groups).subtotal,11);
});
test("Acerola and Cajá default to no milk for Dgustar and never default to paid milk",async()=>{
 for(const flavor of ["acerola","cajá"]){
  const start=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero um suco",ctx,"test");
  const done=(await engine(start,flavor)).result;
  assert.equal(done.stage,"cart",flavor);
  assert.deepEqual(done.draft.cart[0].selections.map(s=>s.option_ids[0]),
   [flavor==="acerola"?"ac":"ca","no"]);
  assert.equal(quoteDraft({...done.draft,channel:"pickup"},ctx).subtotal,8);
 }
 const other={...ctx,store:{...store,display_name:"Outra Loja",public_slug:"outra"}};
 let pending=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero um suco",other,"test");
 pending=sent(pending,"acerola",other);
 assert.equal(pending.stage,"complement");
 assert.match(pending.reply,/Qual preparo do seu suco\?/);
});
test("explicit with milk always overrides the default no-milk shortcut",()=>{
 let r=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero suco",ctx,"test");
 r=sent(r,"acerola com leite");
 assert.equal(r.stage,"cart");
 assert.deepEqual(r.draft.cart[0].selections.map(s=>s.option_ids[0]),["ac","milk"]);
 assert.equal(quoteDraft({...r.draft,channel:"pickup"},ctx).subtotal,10);
});
test("learning from confirmed orders can default only a strongly observed free preparation",()=>{
 const orders=Array.from({length:12},(_,i)=>({status:i===11?"cancelled":"completed",items:[{
  product_id:"juice",quantity:1,selected_complements:[
   {group_id:"su-s",group_name:"Sucos Naturais — escolha o sabor",options:[{id:"ma",name:"Maracujá"}]},
   {group_id:"su-m",group_name:"Suco — com ou sem leite?",options:[{id:"no",name:"Sem leite"}]}
  ]
 }]}));
 const stats=summarizeJuiceChoices(orders,groups,products);
 assert.equal(stats["juice|ma"].withoutMilk,11);
 const result=defaultJuicePreparation({store,product:products[1],groups:groups.slice(1),
  selections:[{group_id:"su-s",option_ids:["ma"]}],learning:stats});
 assert.deepEqual(result,{group_id:"su-m",option_ids:["no"]});
 const choose=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero suco",
  {...ctx,juiceLearning:stats},"test");
 const done=sent(choose,"maracujá",{...ctx,juiceLearning:stats});
 assert.equal(done.stage,"cart");
 assert.deepEqual(done.draft.cart[0].selections.map(s=>s.option_ids[0]),["ma","no"]);
 // The system does not learn from unconfirmed carts or from cancelled orders.
 const noEvidence=summarizeJuiceChoices([{...orders[0],status:"cancelled"}],groups,products);
 assert.deepEqual(noEvidence,{});
});

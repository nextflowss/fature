import test from "node:test";
import assert from "node:assert/strict";
import {freshDraft,quoteDraft,nextCommerceTurn,presentGroup,isVerifiedPendingSelection} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {checkUserCheckoutTurn} from "../base44/functions/nexWhatsAppCommerce/checkoutAgentBridge.mjs";
import {customerProfileFromRows} from "../base44/functions/nexWhatsAppCommerce/customerContext.mjs";
import {cashTenderAmount,explicitFulfillmentChoice} from "../base44/functions/nexWhatsAppCommerce/checkoutConversationPolicy.mjs";

const phone="5598987654321";
const zones=[{id:"z",name:"Canaã I",fee:5,active:true}];
const products=[
 {id:"sand",name:"Sanduíche Natural",price:10,active:true,available:true},
 {id:"juice",name:"Sucos Naturais",price:8,active:true,available:true},
 {id:"bolo",name:"Bolo de Pote",price:15,active:true,available:true}
];
const groups=[
 {id:"fruit",name:"Sabores do suco",product_ids:["juice"],min_select:1,max_select:1,sort_order:1,active:true,
  options:[{id:"go",name:"Goiaba",price:0,active:true}]},
 {id:"milk",name:"Com ou sem leite",product_ids:["juice"],min_select:1,max_select:1,sort_order:2,active:true,
  options:[{id:"yes",name:"Com leite",price:2,active:true},{id:"no",name:"Sem leite",price:0,active:true}]}
];
const store={business_vertical:"food",display_name:"Loja Exemplo",delivery_fee_mode:"zone",is_open:true,
 accept_delivery:true,accept_pickup:true,payment_methods:["Dinheiro","PIX"]};
const customerProfile=customerProfileFromRows(
 [{id:"c1",phone,name:"Jacob",store_id:1}],phone,zones,
 [{id:"a1",contact_phone:phone,customer_name:"Jacob",active:true,street:"Rua C",number:"33",district:"Canaã I"}]);
const ctx={products,groups,categories:[],zones,store,customerProfile,profile:{use_emojis:true}};
const cart=[
 {product_id:"sand",quantity:1,selections:[]},
 {product_id:"juice",quantity:1,selections:[
  {group_id:"fruit",option_ids:["go"]},{group_id:"milk",option_ids:["yes"]}]}
];
const draft=(extra={})=>({...freshDraft(),cart,upsell_shown:true,...extra});
const delivery=()=>draft({channel:"delivery",zone_id:"z",district:"Canaã I",street:"Rua C",
 number:"33",name:"Jacob",payment:"Dinheiro",change_for:50,cash_change_answered:true,
 checkout_started:true,request_id:"old-review"});
const engine=(previous,message)=>runAgentTurn({
 ctx,previous,message,mode:"test",key:"",
 fetchImpl:async()=>{throw Error("A tested deterministic choice must not call OpenAI");}
});

test("modalidade só muda por escolha explícita, nunca pela memória de endereço ou intent inventada",async()=>{
 for(const input of ["entrega","delivery","quero entrega"])assert.equal(explicitFulfillmentChoice(input),"delivery");
 for(const input of ["retirada","quero retirada","quero mudar pra retirada","mudar para retirada","vou para a retirada"])
  assert.equal(explicitFulfillmentChoice(input),"pickup",input);
 for(const input of ["não","nao","sim","o de sempre","usa meu endereço","quero mudar","não quero mudar pra retirada"])
  assert.equal(explicitFulfillmentChoice(input),"",input);
 const no=await engine({stage:"cart",draft:draft()},"não");
 assert.equal(no.result.stage,"channel");
 assert.equal(no.result.draft.channel,"");
 assert.equal(no.result.draft.zone_id,"");
 assert.match(no.result.reply,/entrega.*retirada/);
 const misclassified=applyAgentAction({previous:{stage:"channel",draft:draft()},message:"não",
  plan:{intent:"delivery",normalized_utterance:"entrega"},ctx,mode:"test"});
 assert.equal(misclassified.draft.channel,"");
 assert.equal(misclassified.draft.preferred_channel||"","");
 assert.equal(misclassified.shouldCreate,false);
});
test("modalidade explícita após carrinho conserva oferta opcional e não vira entrega silenciosa",()=>{
 const result=applyAgentAction({previous:{stage:"cart",draft:draft({upsell_shown:false})},
  message:"entrega",plan:{intent:"delivery",normalized_utterance:"entrega"},ctx,mode:"test"});
 assert.equal(result.draft.preferred_channel,"delivery");
 assert.equal(result.draft.channel,"");
 assert.equal(result.stage,"upsell");
});
test("na revisão, retirada recalcula o total e mantém itens, nome, forma e troco",async()=>{
 const previous={stage:"review",draft:delivery()};
 assert.equal(quoteDraft(previous.draft,ctx).total,25);
 const change=(await engine(previous,"quero mudar pra retirada")).result;
 assert.equal(change.stage,"review");
 assert.equal(change.draft.channel,"pickup");
 assert.equal(change.draft.cart.length,2);
 assert.equal(change.draft.name,"Jacob");
 assert.equal(change.draft.payment,"Dinheiro");
 assert.equal(change.draft.change_for,50);
 assert.equal(change.draft.zone_id,"");
 assert.equal(change.draft.district,"");
 assert.equal(change.draft.street,"");
 assert.equal(change.draft.number,"");
 assert.notEqual(change.draft.request_id,previous.draft.request_id);
 assert.equal(quoteDraft(change.draft,ctx).total,20);
 assert.match(change.reply,/\*Total: R\$\s?20,00\*/);
 assert.match(change.reply,/Troco para R\$\s?50,00.*troco: R\$\s?30,00/);
 assert.doesNotMatch(change.reply,/Entrega:|Rua C/);
 assert.match(change.reply,/Retirada: na loja/);
 assert.equal(change.shouldCreate,false);
});
test("mudança de retirada para entrega exige escolher endereço, não presume o último",async()=>{
 const pickup=draft({channel:"pickup",name:"Jacob",payment:"PIX",checkout_started:true,request_id:"old"});
 const updated=(await engine({stage:"review",draft:pickup},"quero mudar para entrega")).result;
 assert.equal(updated.stage,"zone");
 assert.equal(updated.draft.channel,"delivery");
 assert.equal(updated.draft.awaiting_saved_address,true);
 assert.equal(updated.draft.zone_id,"");
 assert.match(updated.reply,/Rua C, 33/);
 assert.doesNotMatch(updated.reply,/\*Total:.*25,00/);
 const pick=checkUserCheckoutTurn({previous:{stage:updated.stage,draft:updated.draft},message:"1",
  plan:{intent:"chat"},ctx,mode:"test"});
 assert.equal(pick.handled,true);
 assert.equal(pick.result.stage,"review");
 assert.equal(pick.result.draft.zone_id,"z");
 assert.equal(pick.result.draft.channel,"delivery");
 assert.equal(quoteDraft(pick.result.draft,ctx).total,25);
 assert.equal(pick.result.shouldCreate,false);
});
test("troco não é perguntado de novo depois de 'pra 50'",async()=>{
 for(const [input,amount] of [["pra 50",50],["para 50",50],["troco pra 50",50],
  ["R$ 50,00",50],["50",50],["50 reais",50],["50,50",50.5],["p/ 50",50]]){
  assert.equal(cashTenderAmount(input),amount,input);
 }
 for(const input of ["Rua C, 50","qual valor para 50?","50 ou 100","sem troco","telefone 50"])
  assert.equal(cashTenderAmount(input),null,input);
 const start={stage:"change",draft:draft({channel:"delivery",zone_id:"z",district:"Canaã I",
  street:"Rua C",number:"33",name:"Jacob",payment:"Dinheiro",cash_change_answered:false})};
 const result=(await engine(start,"pra 50")).result;
 assert.equal(result.stage,"review");
 assert.equal(result.draft.change_for,50);
 assert.equal(result.draft.cash_change_answered,true);
 assert.match(result.reply,/Troco para R\$\s?50,00/);
 assert.equal(result.shouldCreate,false);
});
test("valor de troco insuficiente após mudar para entrega exige novo valor antes da revisão",async()=>{
 const base=draft({channel:"pickup",name:"Jacob",payment:"Dinheiro",
  change_for:22,cash_change_answered:true,checkout_started:true});
 const toDelivery=(await engine({stage:"review",draft:base},"quero mudar pra entrega")).result;
 assert.equal(toDelivery.stage,"zone");
 const picked=checkUserCheckoutTurn({previous:{stage:"zone",draft:toDelivery.draft},message:"1",
  plan:{intent:"chat"},ctx,mode:"test"});
 assert.equal(picked.handled,true);
 assert.equal(picked.result.stage,"change");
 assert.equal(picked.result.draft.change_for,0);
 assert.equal(picked.result.draft.cash_change_answered,false);
 assert.match(picked.result.reply,/total atualizado.*R\$\s?25,00/);
});
test("suco: questiona preparo em duas linhas e aceita abreviações sem inventar acréscimo",()=>{
 const milk=groups[1];
 assert.match(presentGroup(milk,{use_emojis:true},"","Sucos Naturais"),
  /^Qual preparo do seu suco\?\n\n\*C\/ Leite\* \(\+R\$\s?2,00\)\n\*S\/ Leite\*$/);
 let pending=draft({cart:[],pending:{product_id:"juice",quantity:1,selections:[{
  group_id:"fruit",option_ids:["go"]}]},complement_index:1});
 assert.equal(isVerifiedPendingSelection("complement",pending,"c/ leite",ctx),true);
 let selected=nextCommerceTurn({stage:"complement",draft:pending},"c/ leite",ctx,"test");
 assert.equal(selected.stage,"cart",JSON.stringify({reply:selected.reply,pending:selected.draft.pending,selections:selected.draft.cart?.[0]?.selections}));
 assert.deepEqual(selected.draft.cart[0].selections.map(x=>x.option_ids[0]),["go","yes"]);
 assert.equal(quoteDraft(selected.draft,ctx).subtotal,10);
 const other=nextCommerceTurn({stage:"complement",draft:pending},"s/ leite",ctx,"test");
 assert.equal(other.stage,"cart");
 assert.deepEqual(other.draft.cart[0].selections.map(x=>x.option_ids[0]),["go","no"]);
 assert.equal(quoteDraft(other.draft,ctx).subtotal,8);
});

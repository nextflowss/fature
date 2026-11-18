import test from "node:test";
import assert from "node:assert/strict";
import {customerProfileFromRows,loadVerifiedCustomerProfile,useStoredDeliveryAddress} from "../base44/functions/nexWhatsAppCommerce/customerContext.mjs";
import {postSaleIntent,explainPostSale} from "../base44/functions/nexWhatsAppCommerce/postSaleSupport.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
import {freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";

const phone="5598999111122",zone={id:"centro",name:"Centro",fee:3,active:true},catalog={
 products:[{id:"co",name:"Coxinha",price:8,active:true,available:true}],
 categories:[],groups:[],zones:[zone],
 store:{organization_id:"tenant-1",display_name:"Dgustar",payment_methods:["PIX","Dinheiro"],business_vertical:"food",
  public_slug:"dgustar",is_open:true,accept_delivery:true,accept_pickup:true,delivery_fee_mode:"zone",estimated_delivery_time:"30-45 min"},
 profile:{display_name:"Lia",short_replies:true,use_emojis:true,rules:[]}
};
const memoryRows=[{store_id:21,phone:"98999111122",name:"José Sousa",
 street:"Rua da Liberdade",number:"120",district:"Centro",last_order_at:"2026-11-17T17:00:00Z"}];
const activeCart=()=>({...freshDraft(),channel:"delivery",cart:[{product_id:"co",quantity:1,selections:[]}],upsell_shown:true,checkout_started:true});
const call=(stage,draft,message,intent="chat")=>applyAgentAction({
 previous:{stage,draft},message,plan:{intent,normalized_utterance:message},ctx:catalog,mode:"test"
});
test("read-only customer lookup binds exact phone and organization",async()=>{
 let query=null;
 const entity={filter:async(q,opt)=>{query=q;assert.equal(opt.limit,40);return memoryRows;}};
 const found=await loadVerifiedCustomerProfile(entity,"tenant-1",phone,[zone]);
 assert.equal(query.organization_id,"tenant-1");
 assert.ok(query.phone.$in.includes("98999111122"));
 assert.equal(found.recognized,true);
 assert.equal(found.name,"José Sousa");
 assert.deepEqual(found.address,{street:"Rua da Liberdade",number:"120",district:"Centro",zone_id:"centro",reference:""});
 const foreign=customerProfileFromRows(memoryRows,"5598999222233",[zone]);
 assert.equal(foreign.recognized,false);
});
test("conflicting names, branches or addresses do not auto-populate private data",()=>{
 for(const changed of [
  {...memoryRows[0],name:"Ana Paula"},
  {...memoryRows[0],street:"Rua Outra"},
  {...memoryRows[0],store_id:22}
 ]){
  const profile=customerProfileFromRows([...memoryRows,changed],phone,[zone]);
  assert.equal(profile.ambiguous,true);
  assert.equal(profile.address,null);
 }
 const unknownZone=customerProfileFromRows(memoryRows,phone,[]);
 assert.equal(unknownZone.address,null);
});
test("previous address only reused after explicit consent, preserves cart and asks payment once",()=>{
 const ctx={...catalog,customerProfile:customerProfileFromRows(memoryRows,phone,[zone])};
 let d=activeCart();
 let r=applyAgentAction({previous:{stage:"channel",draft:d},message:"entrega",plan:{intent:"delivery"},ctx,mode:"test"});
 assert.equal(r.stage,"zone");
 assert.match(r.reply,/endere[cç]o cadastrado/i);
 assert.equal(r.draft.street,"");
 assert.equal(r.draft.awaiting_saved_address,true);
 r=applyAgentAction({previous:{stage:r.stage,draft:r.draft},message:"Sim",plan:{intent:"chat"},ctx,mode:"test"});
 assert.equal(r.stage,"payment");
 assert.equal(r.draft.street,"Rua da Liberdade");
 assert.equal(r.draft.number,"120");
 assert.equal(r.draft.name,"José Sousa");
 assert.equal(r.draft.zone_id,"centro");
 assert.equal(r.draft.cart.length,1);
 r=applyAgentAction({previous:{stage:r.stage,draft:r.draft},message:"PIX",plan:{intent:"payment"},ctx,mode:"test"});
 assert.equal(r.stage,"review");
 assert.match(r.reply,/Rua da Liberdade, 120/);
});
test("no opt-in means no stored address added",()=>{
 const ctx={...catalog,customerProfile:customerProfileFromRows(memoryRows,phone,[zone])};
 const draft={...activeCart(),saved_address_offered:true,awaiting_saved_address:true};
 const r=applyAgentAction({previous:{stage:"zone",draft},message:"não",plan:{intent:"chat"},ctx,mode:"test"});
 assert.equal(r.stage,"zone");
 assert.equal(r.draft.street,"");
 assert.equal(r.draft.name,"");
 assert.match(r.reply,/bairro/);
 assert.equal(useStoredDeliveryAddress({},null),null);
});
test("post-sale detects ETA/cancel and never implies a cancellation succeeded",()=>{
 assert.equal(postSaleIntent("Ok, previsão de chegada?"),"eta");
 assert.equal(postSaleIntent("Cancela meu pedido!"),"cancel_request");
 const order={id:"abcdefghijkl34",status:"preparing"};
 const eta=explainPostSale({kind:"eta",order,verified:true,store:catalog.store});
 assert.match(eta,/30-45 min/);
 assert.match(eta,/horário exato.*não foi confirmado/);
 const cancellation=explainPostSale({kind:"cancel_request",order,verified:true,store:catalog.store});
 assert.match(cancellation,/Não cancelei sua compra/);
 assert.doesNotMatch(cancellation,/\bfoi cancelad[ao]\b/);
});
test("order-status tool executes without an OpenAI key and never mutates or resets an order",async()=>{
 const original=freshDraft();
 let lookups=0,fetches=0;
 const call=async(text)=>runAgentTurn({
  ctx:catalog,previous:{stage:"done",draft:original},message:text,mode:"live",key:"",
  resolveOrderStatus:async({kind})=>{lookups++;return explainPostSale({kind,order:{id:"order000123",status:"received"},verified:true,store:catalog.store});},
  fetchImpl:async()=>{fetches++;throw Error("must not invoke provider")}
 });
 const eta=await call("Ok, previsão de chegada?");
 assert.equal(eta.result.stage,"done");
 assert.equal(eta.result.shouldCreate,false);
 assert.match(eta.result.reply,/30-45 min/);
 const cancel=await call("Cancela meu pedido!");
 assert.equal(cancel.result.stage,"done");
 assert.equal(cancel.result.shouldCreate,false);
 assert.match(cancel.result.reply,/Não cancelei sua compra/);
 assert.equal(lookups,2);assert.equal(fetches,0);
});

test("pergunta de preço em meio ao checkout responde sem limpar escolhas e sem chamar IA",async()=>{
 const d=activeCart();
 d.pending={product_id:"co",quantity:1,selections:[]};
 let invokes=0;
 const answer=await runAgentTurn({ctx:catalog,previous:{stage:"complement",draft:d},message:"Qual o valor da coxinha?",
  mode:"test",key:"",fetchImpl:async()=>{invokes++;throw Error("unexpected provider request")}});
 assert.equal(invokes,0);
 assert.equal(answer.result.stage,"complement");
 assert.match(answer.result.reply,/Coxinha custa R\$\s*8,00/);
 assert.equal(answer.result.draft.pending.product_id,"co");
});

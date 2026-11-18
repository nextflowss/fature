import test from "node:test";
import assert from "node:assert/strict";
import {businessDay,nextTicketNumber,reserveDailyTicket} from "../base44/functions/createNativeOrder/dailyTicket.mjs";
import {postSaleAction,locatePostSaleOrder,processPostSale} from "../base44/functions/nexWhatsAppCommerce/postSaleWorkflow.mjs";
import {orderStatusNotice,statusNotificationEligible,claimOrderStatusNotification} from "../base44/functions/nexWhatsAppCommerce/orderStatusNotifications.mjs";
import {crossSellSuggestions,crossSellPrompt,selectCrossSell} from "../base44/functions/nexWhatsAppCommerce/salesPlaybook.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {followupEligibility} from "../base44/functions/nexWhatsAppCommerce/followUpPolicy.mjs";
import {applyAgentAction} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";
import {freshDraft} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {explainPostSale} from "../base44/functions/nexWhatsAppCommerce/postSaleSupport.mjs";
const today=new Date().toISOString();
const phone="5598987654321";
const store={organization_id:"company-a",display_name:"Dgustar",business_vertical:"food",
 business_timezone:"America/Fortaleza",is_open:true,accept_delivery:true,accept_pickup:true,
 payment_methods:["PIX"],delivery_fee_mode:"fixed",delivery_fee_default:5};
const order=()=>({id:"f1a33f",organization_id:"company-a",ticket_number:11,ticket_day:businessDay(),
 store_slug:"dgustar",customer_phone:phone,customer_name:"Jacob",fulfillment_type:"delivery",
 address_street:"Rua C",address_number:"33",address_district:"Canaa I",status:"received",
 updated_date:"version-a",payment_status:"pending",subtotal:17,delivery_fee:5,total:22,confirmed_at:today});
test("daily tickets: 1 first day, 11 from next day, tenant CAS and timezone",async()=>{
 const day1="2026-11-18",day2="2026-11-19";
 assert.equal(nextTicketNumber({},day1),1);
 assert.equal(nextTicketNumber({ticket_started_at:"2026-11-18T00:00:00Z",ticket_day:day1,ticket_last_number:10},day1),11);
 assert.equal(nextTicketNumber({ticket_started_at:"2026-11-18T00:00:00Z",ticket_day:day1,ticket_last_number:15},day2),11);
 assert.equal(businessDay(Date.parse("2026-11-19T02:30:00Z"),"America/Fortaleza"),day1);
 let current={id:"store-a",organization_id:"company-a",updated_date:"v1"};
 const entity={
  filter:async()=>({items:[{...current}]}),
  updateMany:async(query,change)=>{
   if(query.updated_date!==current.updated_date)return {updated:0};
   const next=change.$set;
   current={...current,...next,updated_date:"v"+(Number(current.updated_date.slice(1))+1)};
   return {updated:1};
  }
 };
 const first=await reserveDailyTicket(entity,current,Date.parse("2026-11-18T15:00:00Z"));
 const second=await reserveDailyTicket(entity,current,Date.parse("2026-11-18T15:01:00Z"));
 const tomorrow=await reserveDailyTicket(entity,current,Date.parse("2026-11-19T15:00:00Z"));
 assert.deepEqual([first.number,second.number,tomorrow.number],[1,2,11]);
});
test("post-sale: directions, reference collision, and ambiguity",()=>{
 assert.equal(postSaleAction("mudar de entrega pra retirada"),"switch_pickup");
 assert.equal(postSaleAction("mudar de retirada para entrega"),"switch_delivery");
 assert.equal(postSaleAction("cancela meu pedido"),"cancel_request");
 assert.equal(postSaleAction("cade meu pedido?"),"status");
 const orders=[order(),{...order(),id:"abcdef",ticket_number:12}];
 assert.equal(locatePostSaleOrder(orders,"cancela meu pedido").error,"MULTIPLE_ORDERS");
 assert.equal(locatePostSaleOrder(orders,"cancela a senha 11").order.id,"f1a33f");
});
test("post-sale: changing delivery to pickup only after customer confirmation",async()=>{
 let value=order(),calls=0;
 const svc={NativeOrder:{
  filter:async()=>({items:[{...value}]}),
  updateMany:async(query,update)=>{
   calls++;
   assert.equal(query.organization_id,"company-a");
   assert.equal(query.customer_phone,phone);
   assert.equal(query.payment_status,"pending");
   assert.equal(query.updated_date,value.updated_date);
   value={...value,...update.$set,updated_date:"version-b"};
   return {updated:1};
  }
 }};
 const args={svc,ctx:{store,zones:[]},org:"company-a",phone,verifiedOrders:{verified:true,orders:[value]},mode:"live"};
 const proposal=await processPostSale({...args,message:"quero mudar de entrega para retirada",previous:{stage:"done",draft:{}}});
 assert.equal(proposal.result.stage,"post_sale_confirm");
 assert.match(proposal.result.reply,/R\$\s?17,00/);
 assert.equal(calls,0);
 const premature=await processPostSale({...args,message:"confirmar",previous:{stage:"post_sale_confirm",draft:proposal.result.draft}});
 assert.match(premature.result.reply,/confira primeiro/i);
 assert.equal(calls,0);
 const verified=await processPostSale({...args,message:"confirmar",allowMutation:true,previous:{stage:"post_sale_confirm",draft:proposal.result.draft}});
 assert.match(verified.result.reply,/atualizei/i);
 assert.equal(calls,1);
 assert.equal(value.fulfillment_type,"pickup");
 assert.equal(value.delivery_fee,0);
 assert.equal(value.total,17);
});
test("post-sale: paid and preparing orders cannot be cancelled automatically",async()=>{
 const svc={NativeOrder:{filter:async()=>({items:[]}),updateMany:async()=>{throw Error("must not write");}}};
 const args={svc,ctx:{store,zones:[]},org:"company-a",phone,mode:"live",message:"cancela senha 11",previous:{stage:"done",draft:{}}};
 for(const record of [{...order(),payment_status:"paid"},{...order(),status:"preparing"}]){
  const ans=await processPostSale({...args,verifiedOrders:{verified:true,orders:[record]}});
  assert.match(ans.result.reply,/equipe|loja/i);
  assert.equal(ans.result.draft.post_sale_pending,null);
 }
 const simulation=await processPostSale({...args,mode:"test",verifiedOrders:{verified:true,orders:[order()]}});
 assert.match(simulation.result.reply,/simula/i);
});
test("status notifications only for verified recorded transitions",async()=>{
 const pickup={...order(),status:"ready",fulfillment_type:"pickup"};
 assert.match(orderStatusNotice(pickup),/retirar na loja/i);
 assert.doesNotMatch(orderStatusNotice({...order(),status:"ready",fulfillment_type:"delivery"}),/já pode retirar/);
 assert.equal(statusNotificationEligible({...order(),status:"preparing"},"preparing"),true);
 assert.equal(statusNotificationEligible({...order(),status:"preparing",status_notification_claim:"preparing"},"preparing"),false);
 let called=0;
 const entity={updateMany:async(query,change)=>{called++;assert.equal(query.organization_id,"company-a");assert.equal(change.$set.status_notification_claim,"ready");return {updated:1};}};
 assert.equal(await claimOrderStatusNotification(entity,pickup,"ready"),true);
 assert.equal(called,1);
});
test("contextual cross-sell: savory offers soda, natural juice and sweet; sweets only soda",()=>{
 const products=[
  {id:"sal",name:"Coxinha",price:11,category_id:"s",available:true,active:true},
  {id:"ref",name:"Coca-Cola Lata",price:6,category_id:"b",available:true,active:true},
  {id:"suco",name:"Suco Natural",price:8,category_id:"b",available:true,active:true},
  {id:"doce",name:"Pudim",price:9,category_id:"d",available:true,active:true}
 ];
 const ctx={store,categories:[{id:"s",name:"Salgados"},{id:"b",name:"Bebidas"},{id:"d",name:"Doces"}],products};
 const sal=crossSellSuggestions({cart:[{product_id:"sal"}]},ctx);
 assert.equal(sal.beverage.id,"ref");
 assert.equal(sal.beverageAlt.id,"suco");
 assert.equal(sal.dessert.id,"doce");
 assert.match(crossSellPrompt(sal),/Suco Natural/);
 assert.deepEqual(selectCrossSell("quero suco e pudim",sal).map(p=>p.id),["suco","doce"]);
 const sweet=crossSellSuggestions({cart:[{product_id:"doce"}]},ctx);
 assert.equal(sweet.beverage.id,"ref");
 assert.equal(sweet.dessert,null);
 const already=crossSellSuggestions({cart:[{product_id:"sal"},{product_id:"ref"},{product_id:"doce"}]},ctx);
 assert.equal(already.beverage,null);
 assert.equal(already.dessert,null);
});
test("follow-up: abandoned carts only once and only if opted-in and in business hours",()=>{
 const now=Date.parse("2026-11-18T16:00:00Z");
 const session={channel:"whatsapp",status:"open",stage:"cart",last_incoming_id:"x",last_sent_incoming_id:"x",contact_phone:phone,
  last_message_at:new Date(now-6*60000).toISOString(),last_sent_at:new Date(now-6*60000).toISOString(),draft:{cart:[{product_id:"sal"}]}};
 const data={session,store,connection:{status:"connected",automation_mode:"live"},profile:{rules:[{id:"nex_link_followup",active:true}]},expectedIncomingId:"x",now};
 assert.equal(followupEligibility(data).eligible,true);
 assert.equal(followupEligibility({...data,session:{...session,draft:{...session.draft,followup_sent_for:"x"}}}).eligible,false);
 assert.equal(followupEligibility({...data,session:{...session,draft:{...session.draft,followup_opt_out:true}}}).eligible,false);
});


test("single upsell preserves an early pickup choice without asking pickup twice",()=>{
 const ctx={store,categories:[{id:"s",name:"Salgados"},{id:"b",name:"Bebidas"},{id:"d",name:"Doces"}],
  products:[
   {id:"sal",name:"Coxinha",price:11,category_id:"s",active:true,available:true},
   {id:"ref",name:"Coca-Cola Lata",price:6,category_id:"b",active:true,available:true},
   {id:"doce",name:"Pudim",price:9,category_id:"d",active:true,available:true}],
  groups:[],zones:[]};
 const before={stage:"cart",draft:{...freshDraft(),cart:[{product_id:"sal",quantity:1,selections:[]}]}};
 const offered=applyAgentAction({previous:before,message:"retirada",plan:{intent:"pickup",normalized_utterance:"retirada"},ctx,mode:"test"});
 assert.equal(offered.stage,"upsell");
 assert.equal(offered.draft.preferred_channel,"retirada");
 const done=applyAgentAction({previous:offered,message:"sem adicionais",plan:{intent:"decline",normalized_utterance:"sem adicionais"},ctx,mode:"test"});
 assert.equal(done.draft.channel,"pickup");
 assert.notEqual(done.stage,"channel");
});

test("pickup chosen in cart preserves the cross-sell before checkout",()=>{
 const products=[
  {id:"sal",name:"Coxinha",price:11,category_id:"s",available:true,active:true},
  {id:"ref",name:"Coca-Cola Lata",price:6,category_id:"b",available:true,active:true},
  {id:"suco",name:"Suco Natural",price:8,category_id:"b",available:true,active:true},
  {id:"doce",name:"Pudim",price:9,category_id:"d",available:true,active:true}
 ];
 const ctx={store,categories:[{id:"s",name:"Salgados"},{id:"b",name:"Bebidas"},{id:"d",name:"Doces"}],
  products,profile:{display_name:"Sofia",use_emojis:true},groups:[],zones:[]};
 const draft={...freshDraft(),cart:[{product_id:"sal",quantity:1,selections:[]}]};
 const choosing=applyAgentAction({previous:{stage:"cart",draft},message:"retirada",plan:{intent:"pickup",normalized_utterance:"retirada"},ctx,mode:"test"});
 assert.equal(choosing.stage,"upsell");
 assert.equal(choosing.draft.preferred_channel,"retirada");
 assert.equal(choosing.draft.upsell_shown,true);
 assert.match(choosing.reply,/Coca-Cola|Suco Natural/);
 const declined=applyAgentAction({previous:{stage:choosing.stage,draft:choosing.draft},message:"não quero",plan:{intent:"decline",normalized_utterance:"não quero"},ctx,mode:"test"});
 assert.equal(declined.draft.channel,"pickup");
 assert.notEqual(declined.stage,"upsell");
 assert.equal(declined.draft.upsell_shown,true);
});
test("status reply includes ticket without hiding original order number",()=>{
 const msg=explainPostSale({kind:"status",order:{...order(),status:"preparing"},store,verified:true});
 assert.match(msg,/Senha 11/);
 assert.match(msg,/#F1A33F/);
});

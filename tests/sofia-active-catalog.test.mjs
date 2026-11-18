import test from "node:test";
import assert from "node:assert/strict";
import {
  isPaused,isCategoryOpen,isSellable,isOptionAvailable,
  isComplementAvailable,sellableCatalog
} from "../base44/functions/nexWhatsAppCommerce/catalogRules.mjs";
import {
  publicCatalog,activeGroups,activeOptions,freshDraft,nextCommerceTurn
} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {recommendationCandidates,recommendFromCatalog} from "../base44/functions/nexWhatsAppCommerce/salesRecommendations.mjs";
import {crossSellSuggestions,flavorMilkPrompt} from "../base44/functions/nexWhatsAppCommerce/salesPlaybook.mjs";
import {storeSalesBrief} from "../base44/functions/nexWhatsAppCommerce/salesStrategy.mjs";
import {nexBusinessContext as liveContext} from "../base44/functions/nexWhatsAppCommerce/openaiPrompt.mjs";
import {nexBusinessContext as previewContext} from "../base44/functions/previewNex/openaiPrompt.mjs";
import {runAgentTurn} from "../base44/functions/nexWhatsAppCommerce/agentOrchestrator.mjs";
import {safeAgentReply} from "../base44/functions/nexWhatsAppCommerce/agentRuntime.mjs";

const NOW=Date.parse("2026-11-18T15:00:00Z");
const PAUSE="2099-01-01T00:00:00Z";
const ENDED="2020-01-01T00:00:00Z";
const rows=()=>({
 store:{business_vertical:"food",display_name:"Dgustar",public_slug:"dgustar",accept_delivery:true,accept_pickup:true},
 categories:[
  {id:"sal",name:"Salgados",active:true},
  {id:"beb",name:"Bebidas",active:true},
  {id:"doc",name:"Doces",active:true},
  {id:"pause",name:"Combos",active:true,paused_until:PAUSE},
  {id:"off",name:"Pizzas",active:false}
 ],
 products:[
  {id:"co",name:"Coxinha",category_id:"sal",price:11,active:true,available:true,featured:true},
  {id:"cola",name:"Coca-Cola",category_id:"beb",price:6,active:true,available:true,paused_until:PAUSE},
  {id:"suco",name:"Suco Natural",category_id:"beb",price:8,active:true,available:true},
  {id:"pudim",name:"Pudim",category_id:"doc",price:9,active:true,available:true,featured:true},
  {id:"pudim2",name:"Bolo pausado",category_id:"doc",price:10,active:true,available:false},
  {id:"pizza",name:"Pizza desativada",category_id:"off",price:29,active:true,available:true},
  {id:"combo",name:"Combo pausado",category_id:"pause",price:20,active:true,available:true},
  {id:"water",name:"Água esgotada",category_id:"beb",price:3,active:true,available:true,stock_enabled:true,stock_quantity:0},
  {id:"expired",name:"Empada",category_id:"sal",price:7,active:true,available:true,paused_until:ENDED},
  {id:"unassigned",name:"Item sem grupo",price:4,active:true,available:true}
 ],
 groups:[
  {id:"recheio",name:"Recheio",active:true,product_ids:["co"],min_select:1,max_select:1,options:[
    {id:"frango",name:"Frango",active:true,price:0},
    {id:"carne",name:"Carne pausada",active:true,paused_until:PAUSE,price:2},
    {id:"calabresa",name:"Calabresa desativada",active:false,price:2}
  ]},
  {id:"groupPause",name:"Extras pausados",active:true,paused_until:PAUSE,product_ids:["co"],options:[
    {id:"pe",name:"Extra",active:true,price:2}
  ]}
 ],zones:[],profile:{display_name:"Lia",use_emojis:true}
});

test("one availability rule for timed, indefinite, category and stock pauses",()=>{
 const ctx=rows();
 assert.equal(isPaused({paused_until:PAUSE},NOW),true);
 assert.equal(isPaused({paused_until:ENDED},NOW),false);
 // Array.filter passes (row, index); expired pauses must remain available.
 assert.deepEqual([{active:true,paused_until:ENDED}].filter(isCategoryOpen).length,1);
 assert.deepEqual([{active:true,paused_until:ENDED}].filter(isOptionAvailable).length,1);
 assert.deepEqual([{active:true,paused_until:ENDED}].filter(isComplementAvailable).length,1);
 assert.deepEqual([{active:true,available:true,paused_until:ENDED}].filter(isSellable).length,1);
 assert.equal(isCategoryOpen(ctx.categories.find(c=>c.id==="pause"),NOW),false);
 assert.equal(isSellable(ctx.products.find(p=>p.id==="cola"),NOW),false);
 assert.equal(isSellable(ctx.products.find(p=>p.id==="pudim2"),NOW),false);
 assert.equal(isSellable(ctx.products.find(p=>p.id==="water"),NOW),false);
 assert.equal(isOptionAvailable(ctx.groups[0].options[1],NOW),false);
 assert.equal(isComplementAvailable(ctx.groups[1],NOW),false);
 assert.deepEqual(sellableCatalog(ctx.products,ctx.categories,NOW).map(p=>p.id),
  ["co","suco","pudim","expired","unassigned"]);
 assert.deepEqual(publicCatalog(ctx.products,ctx.categories).map(p=>p.id).sort(),
  ["co","expired","pudim","suco","unassigned"].sort());
});

test("a product paused in its category never enters recommendation or fallback selling prompts",()=>{
 const ctx=rows();
 const recommendations=recommendationCandidates("me indica aí",ctx);
 assert.ok(recommendations.some(p=>p.id==="co"));
 assert.ok(recommendations.some(p=>p.id==="suco"));
 assert.ok(recommendations.some(p=>p.id==="pudim"));
 const banned=["cola","pudim2","pizza","combo","water"];
 assert.ok(!recommendations.some(p=>banned.includes(p.id)));
 const reply=recommendFromCatalog("me indica aí",ctx);
 assert.doesNotMatch(reply,/Coca-Cola|Bolo pausado|Pizza desativada|Combo pausado|Água esgotada/);
 const brief=storeSalesBrief(ctx);
 assert.deepEqual(brief.featured.map(p=>p.name).sort(),["Coxinha","Pudim"]);
 assert.ok(!brief.categories.includes("Combos"));
 assert.ok(!brief.categories.includes("Pizzas"));
});

test("paused drink, dessert or category cannot be offered as upsell",()=>{
 const ctx=rows(),draft={cart:[{product_id:"co",quantity:1,selections:[]}]};
 const suggestion=crossSellSuggestions(draft,ctx);
 assert.equal(suggestion.beverage?.id,"suco");
 assert.equal(suggestion.dessert?.id,"pudim");
 assert.equal(suggestion.beverageAlt,null);
 assert.doesNotMatch(JSON.stringify(suggestion),/Coca-Cola|Combo pausado|Água esgotada/);
 ctx.categories.find(c=>c.id==="beb").paused_until=PAUSE;
 ctx.products.find(p=>p.id==="pudim").available=false;
 const paused=crossSellSuggestions(draft,ctx);
 assert.equal(paused.beverage,null);
 assert.equal(paused.dessert,null);
});

test("mandatory complements and flavors exclude paused options without renaming or offering them",()=>{
 const ctx=rows();
 const available=activeGroups(ctx.groups,"co");
 assert.deepEqual(available.map(g=>g.id),["recheio"]);
 assert.deepEqual(activeOptions(available[0]).map(o=>o.name),["Frango"]);
 const flavor={id:"flavor",name:"Sabor",min_select:1,max_select:1,
  options:[{id:"acerola",name:"Acerola",active:true,price:0},
   {id:"uva",name:"Uva indisponível",active:true,paused_until:PAUSE,price:0}]};
 const milk={id:"milk",name:"Leite",min_select:1,max_select:1,
  options:[{id:"with",name:"Com leite",active:true,paused_until:PAUSE},
   {id:"without",name:"Sem leite",active:true}]};
 const message=flavorMilkPrompt([flavor,milk],{use_emojis:true});
 assert.match(message,/Acerola/);
 assert.match(message,/Sem leite/);
 assert.doesNotMatch(message,/Uva indisponível|Com leite\b/);
});

test("a paused item can't be added when the customer explicitly asks for it",()=>{
 const ctx=rows();
 const result=nextCommerceTurn({stage:"product",draft:freshDraft()},"quero Coca-Cola",ctx,"test");
 assert.equal(result.shouldCreate,false);
 assert.equal(result.draft.cart.length,0);
 assert.doesNotMatch(result.reply,/Coca-Cola/);
});

test("a paused upsell during the conversation is withdrawn before confirmation",()=>{
 const ctx=rows(),draft={...freshDraft(),
  cart:[{product_id:"co",quantity:1,selections:[]}],
  upsell_shown:true,upsell_offer:{beverage_id:"cola",dessert_id:"pudim"}};
 const follow=nextCommerceTurn({stage:"upsell",draft},"sim",ctx,"test");
 assert.equal(follow.stage,"upsell");
 assert.equal(follow.draft.cart.length,1);
 assert.equal(follow.draft.upsell_offer.beverage_id,"");
 assert.match(follow.reply,/indisponível/);
 assert.match(follow.reply,/Pudim/);
 assert.doesNotMatch(follow.reply,/Coca-Cola/);
 ctx.products.find(p=>p.id==="pudim").available=false;
 const none=nextCommerceTurn({stage:"upsell",draft},"sim",ctx,"test");
 assert.equal(none.stage,"channel");
 assert.equal(none.draft.cart.length,1);
 assert.doesNotMatch(none.reply,/Coca-Cola|Pudim/);
});

test("AI contexts for WhatsApp and preview exclude all paused catalog rows and variants",()=>{
 const ctx=rows();
 for(const context of [liveContext(ctx),previewContext(ctx)]){
  const body=JSON.stringify(context);
  assert.deepEqual(context.catalog.map(p=>p.name).sort(),
   ["Coxinha","Empada","Item sem grupo","Pudim","Suco Natural"].sort());
  assert.doesNotMatch(body,/Coca-Cola|Pizza desativada|Combo pausado|Bolo pausado|Água esgotada|Carne pausada|Calabresa desativada|Extras pausados/);
  assert.ok(!context.categories.includes("Combos"));
  assert.ok(!context.categories.includes("Pizzas"));
 }
});

test("the assistant recommendation response never names paused products",async()=>{
 const ctx=rows();
 const result=await runAgentTurn({ctx,previous:{stage:"product",draft:freshDraft()},message:"me indica aí",key:""});
 assert.equal(result.result.shouldCreate,false);
 assert.ok(result.result.reply.includes("Coxinha"));
 assert.doesNotMatch(result.result.reply,/Coca-Cola|Bolo pausado|Combo pausado|Pizza desativada/);
});


test("the model's conversational rewrite is rejected if it mentions a paused product",()=>{
 const ctx=rows(),result={stage:"product",draft:freshDraft(),reply:"Quer escolher?"};
 assert.equal(safeAgentReply("Temos Coca-Cola por R$ 6,00, quer pedir?",result,ctx),"");
 assert.equal(safeAgentReply("Temos Combo pausado por R$ 20,00",result,ctx),"");
 assert.ok(safeAgentReply("A Coxinha custa R$ 11,00. Quer pedir?",result,ctx).length>0);
});

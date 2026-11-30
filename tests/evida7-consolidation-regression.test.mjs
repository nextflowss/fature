import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {freshDraft,nextCommerceTurn,parseOptionSelection} from "../base44/functions/nexWhatsAppCommerce/commerceModel.mjs";
import {contrastText,contrastRatio,readableBrandText} from "../src/components/delivery/store/storefrontDesignModel.mjs";
import {createRefreshBatch} from "../src/components/delivery/performance/refreshBatch.mjs";
import {sectionDataKey} from "../src/components/delivery/performance/sectionLoadModel.mjs";

const options=[{id:"a",name:"Molho especial",price:1,active:true,sort_order:1},{id:"b",name:"Queijo extra",price:2,active:true,sort_order:2}];
const optional={id:"extras",name:"Adicionais",active:true,min_select:0,max_select:1,product_ids:["p"],options};
test("optional complements respect menu numbering and explicit refusal",()=>{
 assert.deepEqual(parseOptionSelection("2",optional),{ids:["b"]});
 assert.deepEqual(parseOptionSelection("sem extras",optional),{ids:[]});
 assert.deepEqual(parseOptionSelection("2",{...optional,options:options.slice(0,1)}),{ids:[]});
 assert.ok(parseOptionSelection("sem extras",{...optional,min_select:1}).error);
 assert.deepEqual(parseOptionSelection("2",{...optional,min_select:1}),{ids:["b"]});
 assert.deepEqual(parseOptionSelection("2",{...optional,options:[options[0],{...options[1],active:false}]}),{ids:[]});
});
const ctx={store:{public_slug:"loja-lab",business_vertical:"food",is_open:true,accept_delivery:false,accept_pickup:true,payment_methods:["PIX"]},products:[{id:"p",name:"Suco",active:true,available:true,price:20}],groups:[],categories:[],zones:[],phone:"98900000000"};
const draft={...freshDraft(),name:"Pessoa Teste",channel:"pickup",cart:[{product_id:"p",quantity:1,selections:[]}],payment:"Dinheiro",change_for:70,cash_change_answered:true,request_id:"synthetic-request-01"};
test("changing a disabled cash method to PIX cannot carry old tender",()=>{
 const retry=nextCommerceTurn({stage:"review",draft},"confirmar",ctx,"live");
 assert.equal(retry.stage,"payment");
 assert.equal(retry.shouldCreate,false);
 const selected=nextCommerceTurn({stage:"payment",draft:retry.draft},"PIX",ctx,"live");
 assert.equal(selected.stage,"review");
 assert.equal(selected.draft.change_for,0);
 assert.equal(selected.draft.cash_change_answered,false);
 const confirmed=nextCommerceTurn({stage:"review",draft:selected.draft},"confirmar",ctx,"live");
 assert.equal(confirmed.shouldCreate,true);
 assert.equal(confirmed.request.payment_method,"PIX");
 assert.equal(confirmed.request.cash_change_for,undefined);
 assert.equal(confirmed.request.expected_total,20);
 assert.equal(confirmed.request.client_request_id,draft.request_id);
 assert.equal(nextCommerceTurn(confirmed,"confirmar",ctx,"live").shouldCreate,false);
 assert.equal(draft.change_for,70);
});
test("old non-cash drafts never emit residual cash tender",()=>{
 const confirmed=nextCommerceTurn({stage:"review",draft:{...draft,payment:"PIX"}},"confirmar",ctx,"live");
 assert.equal(confirmed.shouldCreate,true);
 assert.equal(confirmed.request.cash_change_for,undefined);
 assert.equal(confirmed.draft.change_for,0);
});
test("storefront text maintains contrast on opaque colors",()=>{
 assert.equal(contrastText("#767676"),"#ffffff");
 for(let r=0;r<=255;r+=17)for(let g=0;g<=255;g+=17)for(let b=0;b<=255;b+=17){
  const bg="#"+[r,g,b].map(x=>x.toString(16).padStart(2,"0")).join("");
  assert.ok(contrastRatio(contrastText(bg),bg)>=4.5,bg);
 }
 for(const color of ["#0ea5e9","#dc4e76","#ffffff","#767676","#0f172a","invalid"])assert.ok(contrastRatio(readableBrandText(color,"#ffffff"),"#ffffff")>=4.5,color);
 assert.equal(readableBrandText("#0f172a","#ffffff"),"#0f172a");
});
test("checkout sends the same finite total as the review, without changing server price authority",()=>{
 const ui=fs.readFileSync("src/components/delivery/CheckoutFlow.jsx","utf8");
 const handler=fs.readFileSync("base44/functions/createNativeOrder/entry.ts","utf8");
 assert.match(ui,/grandTotal===null\|\|!Number\.isFinite\(grandTotal\)/);
 assert.match(ui,/client_request_id:requestIdRef\.current,\s*expected_total:grandTotal,/);
 assert.match(handler,/toCents\(body\.expected_total,"Total confirmado"\)!==Math\.round\(total\*100\)/);
});
test("fixed refresh windows batch events without leaking callbacks after a tenant switch",()=>{
 let now=0,next=0;const timers=new Map();
 const clock={setTimeout(fn,ms){const id=++next;timers.set(id,{at:now+ms,fn});return id;},clearTimeout(id){timers.delete(id);}};
 const advance=t=>{for(;;){const due=[...timers].filter(([,v])=>v.at<=t).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;timers.delete(due[0]);now=due[1].at;due[1].fn();}now=t;};
 const calls=[];const batch=createRefreshBatch(()=>calls.push(now),250,clock);
 for(let i=0;i<100;i++){advance(i*10);batch.request();}
 advance(1000);assert.deepEqual(calls,[250,500,750,1000]);
 batch.request();assert.equal(timers.size,1);batch.dispose();assert.equal(timers.size,0);advance(1500);assert.equal(calls.length,4);
 assert.notDeepEqual(sectionDataKey("A","finance"),sectionDataKey("B","finance"));
 assert.notDeepEqual(sectionDataKey("A","finance",{start:"2026-11-01"}),sectionDataKey("A","finance",{start:"2026-11-02"}));
});

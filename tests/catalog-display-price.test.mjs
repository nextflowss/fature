import test from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {startingPrice,optionPriceLabel} from "../src/components/delivery/catalog/catalogDisplayPrice.mjs";
import {priceCart} from "../base44/functions/createNativeOrder/pricing.mjs";
const currency=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const product={id:"p",name:"Mini Salgados",price:0,active:true,available:true};
const group={id:"g",name:"Quantidade",active:true,product_ids:["p"],min_select:1,max_select:1,options:[{id:"unit",name:"Unidade",price:.7,active:true},{id:"half",name:"50 un",price:30,active:true},{id:"full",name:"100 un",price:60,active:true}]};
test("zero-base quantity choices show full prices and charge exactly once",()=>{
 assert.equal(startingPrice(product,[group]),.7);
 for(const option of group.options){
  assert.equal(optionPriceLabel(product,group,option,currency),currency.format(option.price));
  for(const quantity of [1,3]){
   const result=priceCart([{product_id:"p",quantity,selections:[{group_id:"g",option_ids:[option.id]}]}],[product],[group]);
   assert.equal(result.subtotal,Math.round(option.price*quantity*100)/100);
  }
 }
});
test("portion values and upsell remain distinct",()=>{
 const portions={...group,options:[{id:"small",price:8},{id:"large",price:13}]};
 const upsell={...group,id:"up",name:"Upsell",min_select:0,options:[{id:"sweet",price:2}]};
 assert.equal(startingPrice(product,[portions,upsell]),8);
 assert.equal(optionPriceLabel(product,upsell,upsell.options[0],currency),"+ "+currency.format(2));
 assert.equal(priceCart([{product_id:"p",quantity:1,selections:[{group_id:"g",option_ids:["large"]},{group_id:"up",option_ids:["sweet"]}]}],[product],[portions,upsell]).subtotal,15);
 assert.throws(()=>priceCart([{product_id:"p",quantity:1,selections:[]}],[product],[portions]));
});
test("fixed-base flavors retain surcharges and included wording",()=>{
 assert.equal(startingPrice({...product,price:8},[group]),8);
 assert.equal(optionPriceLabel({...product,price:8},group,{price:3},currency),"+ "+currency.format(3));
 assert.equal(optionPriceLabel(product,group,{price:0},currency),"Incluído");
 assert.equal(startingPrice(product,[{...group,options:[]}]),null);
});

test("fixed and zero prices reject impossible required complements without changing valid price convention",()=>{
 const fixed={...product,price:8};
 const now=Date.now(),paused=new Date(now+3600000).toISOString(),expired=new Date(now-3600000).toISOString();
 const active={id:"paid",price:2,active:true};
 const required={...group,options:[{...active,active:false},{id:"paused",price:1,active:true,paused_until:paused}]};
 assert.equal(startingPrice(fixed,[required]),null);
 assert.equal(startingPrice(product,[required]),null);
 assert.throws(()=>priceCart([{product_id:"p",quantity:1,selections:[]}],[fixed],[required]));
 const valid={...required,options:[{...active,paused_until:expired}]};
 assert.equal(startingPrice(fixed,[valid]),8);
 assert.equal(startingPrice(product,[valid]),2);
 assert.equal(startingPrice(fixed,[{...required,min_select:0}]),8);
 assert.equal(startingPrice(fixed,[{...required,active:false}]),8);
 assert.equal(startingPrice(fixed,[{...required,product_ids:["other"]}]),8);
 assert.equal(startingPrice(product,[]),0);
 const two={...group,min_select:2,max_select:2,options:[active,{...active,price:3}]};
 assert.equal(startingPrice(fixed,[two]),null);
 assert.equal(startingPrice(product,[two]),null);
 assert.equal(startingPrice(product,[{...two,options:[active,{id:"b",price:3,active:true}]}]),5);
});

test("catalog action guards use null specifically and keep zero as available",()=>{
 const card=readFileSync(new URL("../src/components/delivery/store/StorefrontProductCard.jsx",import.meta.url),"utf8");
 const pos=readFileSync(new URL("../src/components/delivery/pos/PosCatalog.jsx",import.meta.url),"utf8");
 assert.ok(card.includes("displayPrice!==null"));
 assert.ok(card.includes("disabled={!enabled}"));
 assert.ok(card.includes("onClick={enabled?onOrder:undefined}"));
 assert.ok(pos.includes("disabled={blocked||displayPrices.get(item.id)===null}"));
 assert.ok(pos.includes("if(!blocked&&displayPrices.get(item.id)!==null)onPick(item)"));
 assert.ok(pos.includes("availableCount=filtered.filter(item=>displayPrices.get(item.id)!==null).length"));
 assert.ok(pos.includes("{availableCount} disponíveis"));
});

test("service reservation cards use the base quote without mandatory product complements",()=>{
 const card=readFileSync(new URL("../src/components/delivery/store/StorefrontProductCard.jsx",import.meta.url),"utf8");
 const menu=readFileSync(new URL("../src/pages/StoreMenu.jsx",import.meta.url),"utf8");
 assert.ok(card.includes("isService?Number(product.price||0):startingPrice(product,groups)"));
 assert.equal(menu.match(/buttonLabel=\{labels\.button\} isService=\{isService\}/g).length,3);
 assert.ok(menu.includes('if(isService)setSelectedService(product);'));
});


test("integrated price guards retain numeric bounds and distinct feasible choices",()=>{
 const fixed={...product,price:10};
 const option={id:"valid",price:2,active:true};
 const g={...group,min_select:1,max_select:1,options:[option]};
 assert.equal(startingPrice(fixed,[g]),10);
 for(const price of [NaN,Infinity,-1,100001]){
  assert.equal(startingPrice({...fixed,price},[]),null);
  assert.equal(startingPrice(fixed,[{...g,options:[{...option,price}]}]),null);
 }
 for(const min_select of [-1,1.5,31])assert.equal(startingPrice(fixed,[{...g,min_select}]),null);
 assert.equal(startingPrice(fixed,[{...g,max_select:31}]),null);
 assert.equal(startingPrice(fixed,[{...g,min_select:2,max_select:2,options:[option,{...option,price:3}]}]),null);
 assert.equal(startingPrice(product,[{...g,options:[{...option,price:0}]}]),0);
});

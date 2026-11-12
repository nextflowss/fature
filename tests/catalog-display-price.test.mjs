import test from "node:test";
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

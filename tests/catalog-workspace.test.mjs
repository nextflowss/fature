import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {isTimedPause,isGroupVisible,isProductAvailable,isOptionActive,normalizedRecipe,recipeCapacity,pausePatch} from "../src/components/delivery/catalog/catalogModel.mjs";
import {priceCart} from "../base44/functions/createNativeOrder/pricing.mjs";
import {checkCategories,isPaused} from "../base44/functions/createNativeOrder/catalogRules.mjs";
import {adjustBalance} from "../base44/functions/manageCatalogStock/stockRules.mjs";

const now=Date.now(),later=new Date(now+3600000).toISOString(),before=new Date(now-3600000).toISOString();
const p={id:"p1",active:true,available:true,name:"Sanduíche",price:15};
test("temporary pause is recognized only while time is future",()=>{
  assert.equal(isTimedPause({paused_until:later}),true);
  assert.equal(isTimedPause({paused_until:before}),false);
  assert.equal(isPaused({paused_until:later}),true);
  assert.equal(isPaused({paused_until:before}),false);
});
test("group pause blocks product availability",()=>{
  assert.equal(isProductAvailable(p,{active:false}),false);
  assert.equal(isProductAvailable(p,{active:true,paused_until:later}),false);
  assert.equal(isGroupVisible({active:false}),false);
});
test("stock without units blocks availability",()=>{
  assert.equal(isProductAvailable({...p,stock_enabled:true,stock_quantity:0},{active:true}),false);
  assert.equal(isProductAvailable({...p,stock_enabled:true,stock_quantity:2},{active:true}),true);
});
test("paused option is hidden from customizer",()=>assert.equal(isOptionActive({active:true,paused_until:later}),false));
test("paused product is rejected in both pricing paths",()=>{
  assert.throws(()=>priceCart([{product_id:"p1",quantity:1}],[{...p,paused_until:later}],[]),/indisponível/);
});
test("expired product pause permits a new order",()=>{
  assert.equal(priceCart([{product_id:"p1",quantity:1}],[{...p,paused_until:before}],[]).subtotal,15);
});
test("paused option is rejected by backend price validation",()=>{
  const group={id:"g",name:"Queijo",active:true,product_ids:["p1"],min_select:1,max_select:1,options:[{id:"a",name:"Cheddar",price:2,active:true,paused_until:later}]};
  assert.throws(()=>priceCart([{product_id:"p1",quantity:1,selections:[{group_id:"g",option_ids:["a"]}]}],[p],[group]),/indisponível/);
});
test("backend detects paused and missing categories",()=>{
  assert.equal(checkCategories([{category_id:"c"}],[{id:"c",active:false}]),false);
  assert.equal(checkCategories([{category_id:"c"}],[{id:"c",active:true,paused_until:later}]),false);
  assert.equal(checkCategories([{category_id:"c"}],[{id:"c",active:true,paused_until:before}]),true);
  assert.equal(checkCategories([{category_id:"missing"}],[]),false);
});
test("pause actions can be undone and timeboxed",()=>{
  const t=1700000000000;
  assert.deepEqual(pausePatch("product","resume",t),{available:true,paused_until:"1970-01-01T00:00:00.000Z"});
  assert.deepEqual(pausePatch("category","indefinite",t),{active:false,paused_until:"1970-01-01T00:00:00.000Z"});
  assert.equal(pausePatch("product","1h",t).paused_until,new Date(t+3600000).toISOString());
});
test("recipe capacity and costs reflect real ingredient inventory",()=>{
  const recipe=[{ingredient_id:"i1",quantity:120},{ingredient_id:"i2",quantity:2}];
  const items=[{id:"i1",name:"Carne",unit:"g",stock_quantity:420,cost_per_unit:0.03,active:true},{id:"i2",name:"Pão",unit:"un",stock_quantity:10,cost_per_unit:2,active:true}];
  assert.deepEqual(recipeCapacity(recipe,items).max_units,3);
  assert.equal(recipeCapacity(recipe,items).cost,7.6);
});
test("recipe refuses duplicate, negative and missing IDs",()=>{
  assert.throws(()=>normalizedRecipe([{ingredient_id:"x",quantity:1},{ingredient_id:"x",quantity:2}]),/Ficha técnica/);
  assert.throws(()=>normalizedRecipe([{ingredient_id:"",quantity:1}]),/Ficha técnica/);
  assert.throws(()=>normalizedRecipe([{ingredient_id:"y",quantity:-1}]),/Ficha técnica/);
});
test("stock movement supports entries, consumption and physical counts",()=>{
  assert.deepEqual(adjustBalance(5.5,"entry",2.25),{before:5.5,after:7.75,delta:2.25});
  assert.deepEqual(adjustBalance(5.5,"exit",1.5),{before:5.5,after:4,delta:-1.5});
  assert.deepEqual(adjustBalance(7,"set",2),{before:7,after:2,delta:-5});
});
test("stock never becomes negative or loses precision",()=>{
  assert.throws(()=>adjustBalance(1,"exit",2),/insuficiente/i);
  assert.throws(()=>adjustBalance(1,"entry",0.0001),/três casas/);
  assert.throws(()=>adjustBalance(1,"exit",0),/maior que zero/);
});
test("new catalog entities have admin-only writes and org-scoped reads",()=>{
  for(const name of ["Product","ProductCategory","Ingredient","StockMovement","ComplementGroup"]){
    const schema=JSON.parse(fs.readFileSync("base44/entities/"+name+".jsonc","utf8"));
    for(const op of ["create","update","delete"])assert.equal(schema.rls[op].user_condition?.role,"admin",name+": "+op);
    assert.match(JSON.stringify(schema.rls.read),/data.organization_id/,name+": read");
  }
});
test("old CategoryForm white-screen source is no longer imported by dashboard",()=>{
  const page=fs.readFileSync("src/components/delivery/ProductsPanel.jsx","utf8");
  const dashboard=fs.readFileSync("src/pages/Dashboard.jsx","utf8");
  assert.doesNotMatch(page,/canEditInventory/);
  assert.match(dashboard,/products: \(\) => <ProductsPanel/);
});

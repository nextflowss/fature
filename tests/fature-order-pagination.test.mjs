import test from "node:test";
import assert from "node:assert/strict";
import {normalizeOrderPage,collectOrderPages} from "../src/components/delivery/orders/orderPageModel.mjs";
const rows=Array.from({length:80},(_,i)=>({id:"a"+i,organization_id:"A"}));
test("full array has a next page; short array ends",()=>{assert.equal(normalizeOrderPage(rows,"A",0,80).nextOffset,80);assert.equal(normalizeOrderPage(rows.slice(0,1),"A",80,80).nextOffset,undefined);});
test("object response respects explicit pagination metadata",()=>{assert.equal(normalizeOrderPage({items:rows.slice(0,1),has_more:true},"A",80,80).nextOffset,81);assert.equal(normalizeOrderPage({items:rows,has_more:false},"A",0,80).nextOffset,undefined);});
test("invalid, duplicate or cross-tenant rows fail closed",()=>{assert.throws(()=>normalizeOrderPage([{id:"a",organization_id:"B"}],"A",0,80));assert.throws(()=>normalizeOrderPage({items:[],has_more:true},"A",0,80));assert.throws(()=>normalizeOrderPage([rows[0],rows[0]],"A",0,80));});
test("overlapping pages are deduplicated and explicitly marked incomplete",()=>{const result=collectOrderPages([{items:rows},{items:[rows[0],{id:"new"}]}]);assert.equal(result.overlap,true);assert.equal(result.items.length,81);assert.equal(collectOrderPages([{items:rows}]).overlap,false);});

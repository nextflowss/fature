import test from 'node:test';
import assert from 'node:assert/strict';
import {orderedComplementGroups} from '../src/components/delivery/catalog/complementSequence.mjs';
test('upsells follow regular choices even when their saved order is lower',()=>{
 const group=(id,name,sort_order)=>({id,name,sort_order,active:true,product_ids:['p'],options:[]});
 const input=[group('u','Upsell Bebidas',0),group('milk','Com leite',20),group('fruit','Fruta',10),group('dessert','Upsell Docinho',2)];
 assert.deepEqual(orderedComplementGroups(input,'p').map(g=>g.id),['fruit','milk','u','dessert']);
 assert.equal(input[0].id,'u');
 assert.deepEqual(orderedComplementGroups(input,'other'),[]);
});

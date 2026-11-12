import test from 'node:test';
import assert from 'node:assert/strict';
import { couponCode, computeCoupon } from '../base44/functions/managePosSale/couponRules.mjs';

test('coupon code normalized and validated',()=>{
  assert.equal(couponCode(' boasvindas10 '),'BOASVINDAS10');
  assert.throws(()=>couponCode('a'),/inválido/i);
});
test('percentage discount validated in integer cents',()=>{
  assert.equal(computeCoupon({active:true,discount_type:'percent',value:10,min_order:0},42.50),4.25);
});
test('fixed discount capped to item subtotal',()=>{
  assert.equal(computeCoupon({active:true,discount_type:'fixed',value:50,min_order:0},32),32);
});
test('inactive and expired coupons rejected',()=>{
  assert.throws(()=>computeCoupon({active:false,discount_type:'fixed',value:10},30),/inativo/i);
  assert.throws(()=>computeCoupon({active:true,discount_type:'fixed',value:10,ends_at:'2020-01-01T00:00:00.000Z'},30),/expirado/i);
});
test('minimum order prevents coupon',()=>{
  assert.throws(()=>computeCoupon({active:true,discount_type:'percent',value:10,min_order:80},50),/mínimo/i);
});
test('maximum discount obeyed',()=>{
  assert.equal(computeCoupon({active:true,discount_type:'percent',value:50,max_discount:8},50),8);
});

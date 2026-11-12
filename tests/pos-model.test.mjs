import test from 'node:test';
import assert from 'node:assert/strict';
import { addItem, pricePreview, scopeCustomerForMode, validateCustomer, validatePayment, itemSignature } from '../src/components/delivery/pos/posModel.mjs';
import { readCustomer, normalizePayments, readDiscount, assertSentItemsPreserved } from '../base44/functions/managePosSale/posRules.mjs';

test('PDV: totals use cents for delivery, discount and surcharge',()=>{
  const result=pricePreview([{unit_price:4.2,quantity:3},{unit_price:0.7,quantity:1}],{discount:2.5,deliveryFee:5,extraFee:1});
  assert.deepEqual(result,{subtotal:13.3,discount:2.5,deliveryFee:5,extraFee:1,total:16.8});
});
test('PDV: over-discount is rejected',()=>assert.equal(pricePreview([{unit_price:5,quantity:1}],{discount:6}).error,'O desconto não pode superar o subtotal.'));
test('PDV: delivery requires phone name and address',()=>{
  assert.match(validateCustomer('delivery',{name:'Maria',phone:'98999999999',district:'',street:'Rua A',number:'5'}),/bairro/i);
  assert.equal(validateCustomer('delivery',{name:'Maria',phone:'98999999999',district:'Centro',street:'Rua A',number:'5'}),null);
});
test('PDV: counter does not require client identity',()=>assert.equal(validateCustomer('counter',{}),null));
test('PDV: table requires label',()=>assert.match(validateCustomer('table',{}),/mesa/i));
test('PDV: split payment must add to total',()=>{
  assert.equal(validatePayment('Múltiplas formas',50,{paymentParts:[{method:'PIX',amount:20},{method:'Dinheiro',amount:30}]}),null);
  assert.match(validatePayment('Múltiplas formas',50,{paymentParts:[{method:'PIX',amount:20},{method:'Dinheiro',amount:29}]}),/soma/i);
});
test('Backend: confirm payment cannot be inferred from method',()=>{
  assert.throws(()=>normalizePayments('PIX',[],10,'',false),/Confirme/);
});
test('Backend: split payment validation',()=>{
  assert.deepEqual(normalizePayments('Múltiplas formas',[{method:'PIX',amount:12.5},{method:'Dinheiro',amount:7.5}],20,'',true).payment_parts,[{method:'PIX',amount:12.5},{method:'Dinheiro',amount:7.5}]);
  assert.throws(()=>normalizePayments('Múltiplas formas',[{method:'PIX',amount:12},{method:'Dinheiro',amount:7}],20,'',true),/soma/i);
});
test('Backend: paid cash must cover total',()=>{
  assert.throws(()=>normalizePayments('Dinheiro',[],15,10,true),/insuficiente/);
});
test('Backend: invalid discount cannot silently produce negative total',()=>assert.throws(()=>readDiscount(20,30,4,0),/Desconto/));
test('Backend: customer fields validated server-side',()=>assert.throws(()=>readCustomer({name:'A',phone:'9899'},'delivery'),/telefone|nome/i));
test('Backend: preserve already dispatched units when revising table',()=>{
  assert.throws(()=>assertSentItemsPreserved([{items:[{product_id:'a',line_key:'a',quantity:2}]}],[{product_id:'a',line_key:'a',quantity:1}]),/enviados/);
  assert.equal(assertSentItemsPreserved([{items:[{product_id:'a',line_key:'a',quantity:1}]}],[{product_id:'a',line_key:'a',quantity:2}]),true);
});
test('PDV: same add-on choice merges, different choice stays separate',()=>{
  const a={product_id:'x',quantity:1,selections:[{group_id:'g',option_ids:['1']}],notes:'',unit_price:10};
  const b={...a,selections:[{group_id:'g',option_ids:['2']}]};
  assert.notEqual(itemSignature(a),itemSignature(b));
  assert.equal(addItem(addItem([],a),a)[0].quantity,2);
  assert.equal(addItem(addItem([],a),b).length,2);
});

test('PDV: nonnumeric cash received cannot bypass payment checks',()=>{
  assert.match(validatePayment('Dinheiro',20,{cashReceived:'valor errado'}),/inválido/);
});
test('PDV: per-line quantity cannot exceed backend limit',()=>{
  const a={product_id:'x',quantity:30,notes:'',selections:[],unit_price:10};
  const b={...a,quantity:1};
  assert.equal(addItem(addItem([],a),b)[0].quantity,30);
});

test('PDV: hidden delivery contact is not submitted in counter mode',()=>{
  const form={name:'Maria',phone:'98999999999',district:'Centro',street:'Rua 1',number:'10',email:'pessoa@exemplo.com',cpf:'12345678900',table_label:'Mesa 2'};
  const result=scopeCustomerForMode('counter',form);
  assert.equal(result.name,'Maria');
  assert.equal(result.phone,undefined);
  assert.equal(result.street,undefined);
  assert.equal(result.email,undefined);
});
test('PDV: delivery preserves address and excludes table label',()=>{
  const result=scopeCustomerForMode('delivery',{name:'Maria',district:'Centro',street:'Rua A',table_label:'Mesa 7'});
  assert.equal(result.street,'Rua A');
  assert.equal(result.table_label,'');
});

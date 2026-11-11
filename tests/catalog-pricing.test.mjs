import test from "node:test";
import assert from "node:assert/strict";
import { priceCart, OrderValidationError } from "../base44/functions/createNativeOrder/pricing.mjs";

const product = { id: "food-1", name: "Sanduíche", price: 10.50, active: true, available: true };
const group = { id: "extras-1", name: "Queijos", product_ids: ["food-1"], min_select: 1, max_select: 2, active: true,
  options: [{ id: "cheddar", name: "Cheddar", price: 2.25, active: true }, { id: "mussarela", name: "Mussarela", price: 1.75, active: true }, { id: "bacon", name: "Bacon", price: 5, active: false }] };

test("legacy item stays priced by backend without complements", () => {
  const result = priceCart([{ product_id: "food-1", quantity: 2, price: 1 }], [product], []);
  assert.equal(result.subtotal, 21);
  assert.equal(result.items[0].unit_price, 10.5);
});

test("mandatory complement is priced server-side, including multiplicity", () => {
  const result = priceCart([{ product_id: "food-1", quantity: 2, price: 0.01, selections: [{ group_id: "extras-1", option_ids: ["cheddar", "mussarela"] }] }], [product], [group]);
  assert.equal(result.subtotal, 29);
  assert.equal(result.items[0].unit_price, 14.5);
  assert.equal(result.items[0].selected_complements[0].options.length, 2);
});

test("missing mandatory option is rejected", () => {
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1 }], [product], [group]), OrderValidationError);
});

test("paused option is rejected", () => {
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1, selections: [{ group_id: "extras-1", option_ids: ["bacon"] }] }], [product], [group]), /indisponível/);
});

test("foreign or wrong-product group is rejected", () => {
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1, selections: [{ group_id: "other", option_ids: ["cheddar"] }] }], [product], [group]), /inválida/);
});

test("duplicate options are rejected", () => {
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1, selections: [{ group_id: "extras-1", option_ids: ["cheddar", "cheddar"] }] }], [product], [group]), /repetidos/);
});

test("quantities across separate cart lines are checked against stock", () => {
  const stocked = { ...product, stock_enabled: true, stock_quantity: 1 };
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1 }, { product_id: "food-1", quantity: 1 }], [stocked], []), /Estoque insuficiente/);
});

test("negative, NaN or tampered catalog prices are rejected", () => {
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1 }], [{ ...product, price: -10 }], []), /Preço/);
});

test("out-of-range quantity is rejected without coercion", () => {
  assert.throws(() => priceCart([{ product_id: "food-1", quantity: 1.9 }], [product], []), /Quantidade inválida/);
});

test("optional groups allow an empty selection", () => {
  const result = priceCart([{ product_id: "food-1", quantity: 1 }], [product], [{ ...group, min_select: 0 }]);
  assert.equal(result.subtotal, 10.5);
});

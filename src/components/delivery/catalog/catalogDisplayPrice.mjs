import {orderedComplementGroups} from "./complementSequence.mjs";

// Display only. Checkout continues to calculate authoritative prices on the server.
export function startingPrice(product, groups = []) {
  const base = Number(product.price || 0);
  if (base > 0) return base;
  let cents = Math.round(base * 100);
  for (const group of orderedComplementGroups(groups, product.id)) {
    const required = Number(group.min_select || 0);
    if (!required) continue;
    const prices = group.options.map(o => Math.round(Number(o.price || 0) * 100)).sort((a,b) => a-b);
    if (prices.length < required) return null;
    cents += prices.slice(0, required).reduce((sum, value) => sum + value, 0);
  }
  return cents / 100;
}
export function optionPriceLabel(product, group, option, currency) {
  const amount = Number(option.price || 0);
  if (amount === 0) return "Incluído";
  const fullPrice = Number(product.price || 0) === 0 && Number(group.min_select) === 1 && Number(group.max_select) === 1;
  return (fullPrice ? "" : "+ ") + currency.format(amount);
}

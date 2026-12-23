import {canCompleteGroup,orderedComplementGroups} from "./complementSequence.mjs";

// Display only. Checkout continues to calculate authoritative prices on the server.
export function startingPrice(product, groups = []) {
  const base = Number(product.price || 0);
  let cents = Math.round(base * 100);
  for (const group of orderedComplementGroups(groups, product.id)) {
    const required = Number(group.min_select || 0);
    if (!required) continue;
    const options = [...new Map(group.options.map(option => [String(option.id), option])).values()];
    options.sort((a,b) => Math.round(Number(a.price || 0) * 100) - Math.round(Number(b.price || 0) * 100));
    const selected = options.slice(0, required);
    if (!canCompleteGroup(group, selected.map(option => option.id))) return null;
    const prices = selected.map(o => Math.round(Number(o.price || 0) * 100));
    cents += prices.slice(0, required).reduce((sum, value) => sum + value, 0);
  }
  return base > 0 ? base : cents / 100;
}
export function optionPriceLabel(product, group, option, currency) {
  const amount = Number(option.price || 0);
  if (amount === 0) return "Incluído";
  const fullPrice = Number(product.price || 0) === 0 && Number(group.min_select) === 1 && Number(group.max_select) === 1;
  return (fullPrice ? "" : "+ ") + currency.format(amount);
}

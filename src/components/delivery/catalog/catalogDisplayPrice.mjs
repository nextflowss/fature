import {orderedComplementGroups} from "./complementSequence.mjs";

// Display only. Checkout continues to calculate authoritative prices on the server.
export function startingPrice(product, groups = []) {
  const base = Number(product.price ?? 0);
  if (!Number.isFinite(base) || base < 0 || base > 100000) return null;
  if (base > 0) return base;

  let cents = 0;
  for (const group of orderedComplementGroups(groups, product.id)) {
    const required = Number(group.min_select ?? 0);
    const maximum = Number(group.max_select ?? 1);
    if (!Number.isSafeInteger(required) || !Number.isSafeInteger(maximum)
      || required < 0 || maximum < 1 || required > maximum || maximum > 30) return null;
    if (!required) continue;

    const prices = group.options.map(option => {
      const amount = Number(option.price ?? 0);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000) return null;
      const value = Math.round(amount * 100);
      return Number.isSafeInteger(value) ? value : null;
    });
    if (prices.some(price => price === null) || prices.length < required) return null;
    prices.sort((a, b) => a - b);
    cents += prices.slice(0, required).reduce((sum, value) => sum + value, 0);
    if (!Number.isSafeInteger(cents) || cents > 10000000) return null;
  }
  return cents / 100;
}
export function optionPriceLabel(product, group, option, currency) {
  const amount = Number(option.price || 0);
  if (amount === 0) return "Incluído";
  const fullPrice = Number(product.price || 0) === 0 && Number(group.min_select) === 1 && Number(group.max_select) === 1;
  return (fullPrice ? "" : "+ ") + currency.format(amount);
}

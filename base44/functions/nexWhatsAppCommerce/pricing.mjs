import { isSellable, isOptionAvailable, isComplementAvailable } from "./catalogRules.mjs";
// Backend-only price authority. Browser-submitted amounts are always ignored.
export class OrderValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "OrderValidationError";
    this.status = status;
  }
}
export function toCents(value, label = "Valor") {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000) {
    throw new OrderValidationError(label + " inválido no cardápio.");
  }
  return Math.round(amount * 100);
}
const money = cents => Math.round(cents) / 100;
const cleanId = value => typeof value === "string" ? value.trim().slice(0, 120) : "";

export function priceCart(requestedItems, products, complementGroups = []) {
  if (!Array.isArray(requestedItems) || requestedItems.length < 1 || requestedItems.length > 40) {
    throw new OrderValidationError("Quantidade de itens inválida.");
  }
  const productMap = new Map(products.map(p => [String(p.id), p]));
  const groups = Array.isArray(complementGroups) ? complementGroups : [];
  const quantitiesByProduct = new Map();
  const normalized = [];
  let subtotalCents = 0;
  let totalUnits = 0;

  for (const entry of requestedItems) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new OrderValidationError("Item inválido no pedido.");
    }
    const product = productMap.get(cleanId(entry.product_id));
    if (!product || !isSellable(product)) {
      throw new OrderValidationError("Produto indisponível: " + (product?.name || "item não encontrado") + ".");
    }
    const quantity = Number(entry.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 30) {
      throw new OrderValidationError("Quantidade inválida em um dos itens.");
    }
    totalUnits += quantity;
    if (totalUnits > 100) throw new OrderValidationError("Limite de unidades por pedido atingido.");

    const productId = String(product.id);
    quantitiesByProduct.set(productId, (quantitiesByProduct.get(productId) || 0) + quantity);
    const selections = entry.selections ?? [];
    if (!Array.isArray(selections) || selections.length > 20) throw new OrderValidationError("Complementos inválidos.");

    const attachedGroups = groups.filter(g => isComplementAvailable(g) && Array.isArray(g.product_ids) && g.product_ids.includes(productId));
    const groupMap = new Map(attachedGroups.map(g => [String(g.id), g]));
    const selectionsByGroup = new Map();
    for (const row of selections) {
      const groupId = cleanId(row?.group_id);
      if (!groupMap.has(groupId) || selectionsByGroup.has(groupId) || !Array.isArray(row.option_ids) || row.option_ids.length > 30) {
        throw new OrderValidationError("Lista de complementos inválida para este produto.");
      }
      selectionsByGroup.set(groupId, row.option_ids.map(cleanId));
    }

    let unitCents = toCents(product.price, "Preço do produto");
    const selectedComplements = [];
    for (const group of attachedGroups) {
      const groupId = String(group.id);
      const pickedIds = selectionsByGroup.get(groupId) || [];
      const min = Number(group.min_select ?? 0);
      const max = Number(group.max_select ?? 1);
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < 1 || max < min || max > 30) {
        throw new OrderValidationError("Configuração inválida no grupo " + group.name + ".");
      }
      if (new Set(pickedIds).size !== pickedIds.length || pickedIds.some(id => !id)) {
        throw new OrderValidationError("Complementos repetidos ou inválidos.");
      }
      if (pickedIds.length < min || pickedIds.length > max) {
        throw new OrderValidationError("Selecione entre " + min + " e " + max + " opção(ões) em " + group.name + ".");
      }
      const options = new Map((Array.isArray(group.options) ? group.options : []).filter(o => isOptionAvailable(o)).map(o => [String(o.id), o]));
      const chosen = pickedIds.map(id => {
        const option = options.get(id);
        if (!option) throw new OrderValidationError("Complemento indisponível em " + group.name + ".");
        const cents = toCents(option.price, "Preço do complemento");
        unitCents += cents;
        return { id, name: String(option.name || "").slice(0, 120), price: money(cents) };
      });
      if (chosen.length) selectedComplements.push({ group_id: groupId, group_name: String(group.name || "").slice(0, 120), options: chosen });
    }
    subtotalCents += unitCents * quantity;
    if (subtotalCents > 10_000_000) throw new OrderValidationError("Valor máximo do pedido excedido.");
    normalized.push({
      product_id: productId,
      name: String(product.name || "").slice(0, 200),
      quantity,
      base_price: money(toCents(product.price)),
      unit_price: money(unitCents),
      total: money(unitCents * quantity),
      selected_complements: selectedComplements,
      notes: typeof entry.notes === "string" ? entry.notes.trim().slice(0, 300) : "",
    });
  }
  for (const [productId, orderedQuantity] of quantitiesByProduct) {
    const product = productMap.get(productId);
    if (product.stock_enabled === true && Number(product.stock_quantity || 0) < orderedQuantity) {
      throw new OrderValidationError("Estoque insuficiente para " + product.name + ".");
    }
  }
  return { items: normalized, subtotal: money(subtotalCents), totalUnits };
}

export class StockError extends Error { constructor(message,status=400){super(message);this.status=status;} }
export const roundStock=value=>Math.round((Number(value)+Number.EPSILON)*1000)/1000;
export function adjustBalance(before,direction,quantity) {
  const start=Number(before), qty=Number(quantity);
  if(!Number.isFinite(start)||start<0||!Number.isFinite(qty)||qty<0||qty>1e7) throw new StockError("Quantidade inválida.");
  if(!["entry","exit","set"].includes(direction)) throw new StockError("Tipo de movimentação inválido.");
  if(direction!=="set"&&qty===0) throw new StockError("Informe uma quantidade maior que zero.");
  if(roundStock(qty)!==qty) throw new StockError("Use até três casas decimais.");
  const after=roundStock(direction==="entry"?start+qty:direction==="exit"?start-qty:qty);
  if(after<0) throw new StockError("Estoque insuficiente para registrar esta saída.",409);
  if(after>1e8) throw new StockError("Saldo máximo excedido.");
  return {before:roundStock(start),after,delta:roundStock(after-start)};
}
export function planIngredientReversal(debits, ingredients, restoredDebitIds) {
  const invalidDebit = () => { throw new StockError("Baixa inválida."); };
  const inconsistent = () => { throw new StockError("Estorno inconsistente.", 409); };
  const toThousandths = (value, min, max) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) return null;
    const integer = Math.round(value * 1000);
    return Number.isSafeInteger(integer) && integer / 1000 === value ? integer : null;
  };

  if (!Array.isArray(debits) || !Array.isArray(ingredients) || !Array.isArray(restoredDebitIds)) invalidDebit();

  const debitIds = new Set();
  const ingredientIds = new Set();
  const debitAmounts = new Map();
  for (const debit of debits) {
    if (!debit || typeof debit !== "object" || Array.isArray(debit) || typeof debit.debit_id !== "string" || debit.debit_id.length === 0 || debit.debit_id.trim() !== debit.debit_id || typeof debit.ingredient_id !== "string" || debit.ingredient_id.length === 0 || debit.ingredient_id.trim() !== debit.ingredient_id || debitIds.has(debit.debit_id) || ingredientIds.has(debit.ingredient_id)) invalidDebit();
    const amount = toThousandths(debit.quantity, 0.001, 10000000);
    if (amount === null) invalidDebit();
    debitIds.add(debit.debit_id);
    ingredientIds.add(debit.ingredient_id);
    debitAmounts.set(debit.debit_id, amount);
  }

  const restoredIds = new Set();
  for (const id of restoredDebitIds) {
    if (typeof id !== "string" || id.length === 0 || id.trim() !== id || !debitIds.has(id) || restoredIds.has(id)) inconsistent();
    restoredIds.add(id);
  }
  if (restoredIds.size !== 0 && restoredIds.size !== debitIds.size) inconsistent();
  if (debitIds.size === 0 || restoredIds.size === debitIds.size) return [];

  const available = new Map();
  for (const ingredient of ingredients) {
    if (!ingredient || typeof ingredient !== "object" || Array.isArray(ingredient) || typeof ingredient.id !== "string" || ingredient.id.length === 0 || ingredient.id.trim() !== ingredient.id || available.has(ingredient.id) || toThousandths(ingredient.stock_quantity, 0, 100000000) === null || (ingredient.active !== undefined && typeof ingredient.active !== "boolean")) {
      throw new StockError("Insumo inválido.");
    }
    available.set(ingredient.id, toThousandths(ingredient.stock_quantity, 0, 100000000));
  }

  const plan = [];
  for (const debit of debits) {
    const balance = available.get(debit.ingredient_id);
    if (balance === undefined) throw new StockError("Insumo indisponível.");
    const after = balance + debitAmounts.get(debit.debit_id);
    if (!Number.isSafeInteger(after) || after > 100000000000) throw new StockError("Saldo máximo excedido.");
    plan.push({ debit_id: debit.debit_id, ingredient_id: debit.ingredient_id, quantity: debitAmounts.get(debit.debit_id) / 1000, balance_before: balance / 1000, balance_after: after / 1000 });
  }
  plan.sort((a, b) => a.ingredient_id < b.ingredient_id ? -1 : a.ingredient_id > b.ingredient_id ? 1 : 0);
  return plan;
}

export const checkUnit = unit => ["un","g","kg","ml","l"].includes(unit);

export function planIngredientConsumption(lines, ingredients) {
  const invalidRecipe = () => { throw new StockError("Ficha técnica inválida."); };
  const toThousandths = (value, min, max) => {
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) return null;
    const integer = Math.round(value * 1000);
    return Number.isSafeInteger(integer) && integer / 1000 === value ? integer : null;
  };

  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 40 || !Array.isArray(ingredients)) invalidRecipe();

  let totalLines = 0;
  const required = new Map();
  for (const line of lines) {
    if (!line || typeof line !== "object" || Array.isArray(line) || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 30) invalidRecipe();
    totalLines += line.quantity;
    if (!Number.isSafeInteger(totalLines) || totalLines > 100) invalidRecipe();
    const recipe = line.recipe_ingredients === undefined ? [] : line.recipe_ingredients;
    if (!Array.isArray(recipe)) invalidRecipe();
    const seen = new Set();
    for (const entry of recipe) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry) || typeof entry.ingredient_id !== "string" || entry.ingredient_id.length === 0 || entry.ingredient_id.trim() !== entry.ingredient_id || toThousandths(entry.quantity, 0.001, 100000) === null || seen.has(entry.ingredient_id)) invalidRecipe();
      seen.add(entry.ingredient_id);
      const unit = toThousandths(entry.quantity, 0.001, 100000);
      const product = unit * line.quantity;
      if (!Number.isSafeInteger(product)) invalidRecipe();
      const sum = (required.get(entry.ingredient_id) || 0) + product;
      if (!Number.isSafeInteger(sum)) invalidRecipe();
      required.set(entry.ingredient_id, sum);
    }
  }

  const available = new Map();
  for (const ingredient of ingredients) {
    if (!ingredient || typeof ingredient !== "object" || Array.isArray(ingredient) || typeof ingredient.id !== "string" || ingredient.id.length === 0 || !Number.isFinite(ingredient.stock_quantity) || toThousandths(ingredient.stock_quantity, 0, 100000000) === null || (ingredient.active !== undefined && typeof ingredient.active !== "boolean") || available.has(ingredient.id)) {
      throw new StockError("Insumo inválido.");
    }
    available.set(ingredient.id, { balance: toThousandths(ingredient.stock_quantity, 0, 100000000), active: ingredient.active });
  }

  const plan = [];
  for (const [ingredient_id, quantity] of required) {
    const record = available.get(ingredient_id);
    if (!record || record.active === false) throw new StockError("Insumo indisponível.");
    if (quantity > record.balance) throw new StockError("Estoque insuficiente.", 409);
    const after = record.balance - quantity;
    if (!Number.isSafeInteger(after)) throw new StockError("Estoque insuficiente.", 409);
    plan.push({ ingredient_id, quantity: quantity / 1000, balance_before: record.balance / 1000, balance_after: after / 1000 });
  }
  plan.sort((a, b) => a.ingredient_id < b.ingredient_id ? -1 : a.ingredient_id > b.ingredient_id ? 1 : 0);
  return plan;
}

// Pure, reusable POS calculations. Monetary values are integer cents until display.
export const POS_MODES = [
  { id: "delivery", label: "Delivery" },
  { id: "pickup", label: "Retirada" },
  { id: "counter", label: "Balcão Express" },
  { id: "table", label: "Mesa" },
];

export const PAYMENT_METHODS = [
  { id: "Dinheiro", label: "Dinheiro" },
  { id: "PIX", label: "PIX" },
  { id: "Cartão de débito", label: "Cartão débito" },
  { id: "Cartão de crédito", label: "Cartão crédito" },
];

export const money = new Intl.NumberFormat("pt-BR", { style:"currency", currency:"BRL" });
export const inputClass = "w-full min-w-0 rounded-xl border border-white/10 bg-[#0c1018] px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-400/50";

export function cents(value) {
  const raw = typeof value === "string" ? value.trim().replace(/^R\$\s*/i,"") : value;
  if (typeof raw === "string" && !/^\d+(?:[.,]\d{1,2})?$/.test(raw)) return NaN;
  const num = Number(typeof raw === "string" ? raw.replace(",", ".") : raw);
  if (!Number.isFinite(num) || num < 0 || num > 1000000) return NaN;
  return Math.round(num * 100);
}
export const amount = c => Math.round(c) / 100;

export function pricePreview(items, /** @type {{discount?:string|number,deliveryFee?:string|number,extraFee?:string|number}} */ { discount = 0, deliveryFee = 0, extraFee = 0 } = {}) {
  const subtotalCents = items.reduce((sum, item) => sum + Math.round((Number(item.unit_price) || 0) * 100) * Number(item.quantity || 0), 0);
  const discountCents = cents(discount), deliveryCents = cents(deliveryFee), extraCents = cents(extraFee);
  if (![subtotalCents, discountCents, deliveryCents, extraCents].every(Number.isFinite)) return { error:"Valor inválido." };
  if (discountCents > subtotalCents) return { error:"O desconto não pode superar o subtotal." };
  return { subtotal:amount(subtotalCents), discount:amount(discountCents), deliveryFee:amount(deliveryCents),
    extraFee:amount(extraCents), total:amount(subtotalCents - discountCents + deliveryCents + extraCents) };
}

export const cleanPhone = phone => String(phone || "").replace(/\D/g, "");
export const newCustomer = () => ({ name:"", phone:"", district:"", street:"", number:"", reference:"", city:"", postal_code:"", birthday:"", email:"", cpf:"", scheduled_at:"", table_label:"", default_address:false });
export const createDraft = (id) => ({
  id, mode:"counter", customer:newCustomer(), items:[], notes:"", discount:"", extra_fee:"", coupon_code:"", coupon_discount:0,
  payment_method:"Dinheiro", payment_parts:[], cash_received:"", savedTable:null, saleRequestId:null,
});

export function scopeCustomerForMode(mode, customer) {
  const c=customer||{};
  const basic={name:c.name||"",cpf:c.cpf||"",scheduled_at:c.scheduled_at||""};
  if (mode==="counter") return basic;
  if (mode==="pickup") return {...basic,phone:c.phone||"",birthday:c.birthday||"",email:c.email||""};
  if (mode==="table") return {...basic,phone:c.phone||"",birthday:c.birthday||"",email:c.email||"",table_label:String(c.table_label||"").trim()};
  return {...c,table_label:""};
}

export function validateCustomer(mode, customer) {
  const phone = cleanPhone(customer.phone);
  if (mode === "delivery" || mode === "pickup") {
    if (phone.length < 10 || phone.length > 13) return "Informe o telefone com DDD.";
    if (String(customer.name || "").trim().length < 2) return "Informe o nome do cliente.";
  }
  if (mode === "delivery") {
    if (!String(customer.district || "").trim()) return "Selecione ou informe o bairro.";
    if (!String(customer.street || "").trim() || !String(customer.number || "").trim()) return "Informe rua e número de entrega.";
  }
  if (mode === "table" && !String(customer.table_label || "").trim()) return "Informe o número da mesa ou comanda.";
  if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) return "O e-mail informado é inválido.";
  const digits = cleanPhone(customer.cpf);
  if (digits && digits.length !== 11) return "O CPF precisa ter 11 dígitos.";
  if (customer.scheduled_at) {
    const when = new Date(customer.scheduled_at);
    if (!Number.isFinite(when.getTime()) || when.getTime() < Date.now() - 30000) return "O agendamento deve ser para uma data futura.";
  }
  return null;
}
export function validatePayment(method, total, { cashReceived = "", paymentParts = [] } = {}) {
  const totalCents = cents(total);
  if (!Number.isFinite(totalCents)) return "Total inválido.";
  if (method === "Múltiplas formas") {
    if (!Array.isArray(paymentParts) || paymentParts.length < 2) return "Informe pelo menos duas formas de pagamento.";
    if (paymentParts.some(p => !PAYMENT_METHODS.some(m => m.id === p.method) || !Number.isFinite(cents(p.amount)) || cents(p.amount) <= 0)) return "Confira as formas e valores recebidos.";
    const paid = paymentParts.reduce((sum,p)=>sum+cents(p.amount),0);
    if (paid !== totalCents) return "A soma dos pagamentos precisa ser igual ao total.";
  } else if (!PAYMENT_METHODS.some(m=>m.id===method)) {
    return "Escolha uma forma de pagamento.";
  } else if (method === "Dinheiro" && cashReceived !== "") {
    const received = cents(cashReceived);
    if (!Number.isFinite(received)) return "O valor recebido em dinheiro é inválido.";
    if (received < totalCents) return "O dinheiro recebido não cobre o valor da venda.";
  }
  return null;
}

export function itemSignature(item) {
  return JSON.stringify([item.product_id, (item.selections || []).map(s=>({group_id:s.group_id,option_ids:[...(s.option_ids||[])].sort()})).sort((a,b)=>a.group_id.localeCompare(b.group_id)), String(item.notes || "").trim()]);
}
export function addItem(existing, newItem) {
  const signature = itemSignature(newItem);
  const index = existing.findIndex(item => itemSignature(item) === signature);
  const quantity = Math.max(1,Math.min(30,Number(newItem.quantity || 1)));
  if (index === -1) return [...existing, { ...newItem, line_key:signature, quantity }];
  const old=existing[index];
  if (old.quantity + quantity > 30) return existing;
  return existing.map((item,i)=>i===index?{...item,quantity:old.quantity+quantity}:item);
}
export function isSentLineEditable(item, batches = []) {
  const signature = String(item.line_key || itemSignature(item));
  return !batches.some(b => (b.items || []).some(sent => String(sent.line_key || sent.product_id) === signature));
}

/** Local work not yet recorded by the server. Do not persist customer data in browser storage. */
export function hasUnsavedPosDraft(draft) {
  if (!draft) return false;
  const hasPaymentDraft = Boolean(String(draft.cash_received ?? "").trim()) ||
    Boolean(draft.payment_parts?.length);
  if (draft.savedTable) {
    return Boolean(draft.tableDirty || hasPaymentDraft ||
      (draft.payment_method && draft.payment_method !== (draft.savedTable.payment_method || "Dinheiro")));
  }
  return Boolean(draft.items?.length || hasPaymentDraft || draft.saleRequestId ||
    (draft.payment_method && draft.payment_method!=="Dinheiro") ||
    [draft.notes, draft.discount, draft.extra_fee, draft.coupon_code, draft.coupon_discount]
      .some(value => Boolean(value)) ||
    Object.values(draft.customer || {}).some(value => typeof value === "string" && value.trim() !== ""));
}

/** A new table must never inherit items or the request ID of a previously opened table. */
export function draftForNewTable(draft, label) {
  const base = draft.savedTable ? createDraft(draft.id) : draft;
  return { ...base, mode: "table", savedTable: null, tableDirty: false,
    customer: { ...base.customer, table_label: label } };
}

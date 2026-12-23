// Pure adaptation for unified Orders board. Never mutate imported orders.
export const STATUS_META = Object.freeze({
  received: { label: "RECEBIDOS", title: "Recebido", tint: "bg-[#fff0a3]", card: "bg-[#fff8d9]", empty: "Nenhum pedido recebido" },
  preparing: { label: "ACEITOS", title: "Aceito / em preparo", tint: "bg-[#9faefd]", card: "bg-[#eef1ff]", empty: "Nenhum pedido aceito" },
  ready: { label: "PRONTOS", title: "Pronto", tint: "bg-[#c8f0d3]", card: "bg-[#e5fae9]", empty: "Nenhum pedido pronto" },
  out_for_delivery: { label: "SAIU", title: "Saiu para entrega", tint: "bg-[#a6dced]", card: "bg-[#e2f6fc]", empty: "Nenhum pedido saiu" },
  completed: { label: "ENTREGUES", title: "Concluído", tint: "bg-[#e5c3f8]", card: "bg-[#e8f9e9]", empty: "Nenhum pedido entregue" },
  table_completed: { label: "ENTREGUES MESAS", title: "Servido", tint: "bg-[#cf80cd]", card: "bg-[#edf9e8]", empty: "Nenhuma mesa servida" },
  cancelled: { label: "CANCELADOS", title: "Cancelado", tint: "bg-[#f4a3a0]", card: "bg-[#f6b0aa]", empty: "Nenhum pedido cancelado" },
  unknown: { label: "NÃO MAPEADOS", title: "Status não confirmado", tint: "bg-[#e2e8f0]", card: "bg-[#f1f5f9]", empty: "Nenhum pedido sem status" },
});
export const moneyBR = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
const externalPaymentCodes = { "01":"Dinheiro", "03":"Cartão de crédito", "04":"Cartão de débito", "10":"Vale alimentação", "11":"Vale refeição", "17":"Pix", "18":"Transferência" };
const externalPaymentLabel = code => { const raw = String(code || "").trim(); return externalPaymentCodes[raw.padStart(2,"0")] || raw; };
export const asArray = (result) => Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : []);
/** @param {any} v @param {any} [fallback] */
const value = (v, fallback = "") => (v === null || v === undefined || v === "") ? fallback : v;
const number = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const orderDate = (v) => {
  const date = v ? new Date(v) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
export function localDay(value, timeZone = "America/Fortaleza") {
  const date = orderDate(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(date);
  const get = key => parts.find(part => part.type === key)?.value;
  return [get("year"), get("month"), get("day")].join("-");
}
export function orderTime(value) {
  const date = orderDate(value);
  return date ? new Intl.DateTimeFormat("pt-BR", { timeZone:"America/Fortaleza", hour:"2-digit", minute:"2-digit", second:"2-digit" }).format(date) : "—";
}
export function orderDateTime(value) {
  const date = orderDate(value);
  return date ? new Intl.DateTimeFormat("pt-BR", { timeZone:"America/Fortaleza", dateStyle:"short", timeStyle:"short" }).format(date) : "—";
}
const normalizedItems = (items = []) => Array.isArray(items) ? items.map((item, index) => ({
  id: String(item.id || item.item_id || index),
  name: String(value(item.name, value(item.description,"Item"))),
  quantity: number(value(item.quantity,1)),
  unit_price: number(value(item.unit_price, item.price)),
  total: number(value(item.total, value(item.total_value, number(value(item.unit_price,item.price)) * number(value(item.quantity,1))))),
  notes: String(value(item.notes)),
  selected_complements: Array.isArray(item.selected_complements) ? item.selected_complements : [],
})) : [];
export function normalizeNative(order) {
  const status = Object.prototype.hasOwnProperty.call(STATUS_META, order.status) ? order.status : "unknown";
  const address = [order.address_street, order.address_number, order.address_district].filter(Boolean).join(", ");
  return {
    key: "native:" + order.id, id: String(order.id), source: "native", sourceLabel: "Cardápio Next",
    status, rawStatus: order.status, number: String(order.id).slice(-6).toUpperCase(),
    ticketNumber: Number.isSafeInteger(order.ticket_number) && order.ticket_number>0 ? order.ticket_number : null,
    type: order.fulfillment_type === "table" ? "table" : order.fulfillment_type === "delivery" ? "delivery" : "pickup",
    customer: String(value(order.customer_name, "Cliente não informado")), phone: String(value(order.customer_phone)),
    time: value(order.confirmed_at,order.created_date), scheduled: value(order.scheduled_at),
    total: number(order.total), subtotal: number(order.subtotal), deliveryFee: number(order.delivery_fee),
    discount: number(order.discount), extraFee: number(order.extra_fee), payment: String(value(order.payment_method)),
    paymentState: String(value(order.payment_status, "pending")), address, district: String(value(order.address_district)),
    notes: String(value(order.notes)), operator: String(value(order.operator_name)), table: String(value(order.table_label)),
    preparationMinutes: number(order.preparation_minutes), deliveryMinutes: number(order.delivery_minutes),
    prepStartedAt: order.prep_started_at, readyAt: order.ready_at, dispatchedAt: order.dispatched_at, completedAt: order.completed_at,
    cancellationReason: String(value(order.cancellation_reason)), items: normalizedItems(order.items),
    editable: true, raw: order,
  };
}
export function normalizePos(sale) {
  const items = normalizedItems(sale.items);
  if (!items.length && !(sale.kitchen_batches || []).length) return null;
  const batches = Array.isArray(sale.kitchen_batches) ? sale.kitchen_batches : [];
  let status;
  if (sale.status === "cancelled") status = "cancelled";
  else if (sale.kitchen_dispatch_pending === true || (batches.length === 0 && sale.status === "open")) status = "received";
  else if (batches.some(batch => batch.status === "received")) status = "received";
  else if (batches.some(batch => batch.status === "preparing")) status = "preparing";
  else if (batches.some(batch => batch.status === "ready")) status = "ready";
  else if (batches.length && batches.every(batch => batch.status === "completed")) status = "completed";
  else if (sale.status === "completed") status = "completed";
  else status = "unknown";
  return {
    key: "pos:" + sale.id, id: String(sale.id), source: "pos", sourceLabel: "PDV Next",
    status, number: String(sale.id).slice(-6).toUpperCase(),
    type: sale.sale_type === "table" ? "table" : (["delivery","pickup","counter"].includes(sale.fulfillment_type) ? sale.fulfillment_type : "counter"), table: String(value(sale.table_label)),
    customer: String(value(sale.customer_name, sale.table_label || "Balcão Express")), phone: String(value(sale.customer_phone)),
    time: value(sale.opened_at,sale.created_date), scheduled: String(value(sale.scheduled_at)),
    total: number(sale.total), subtotal: number(sale.subtotal), deliveryFee: number(sale.delivery_fee),
    discount: number(sale.discount), extraFee: number(sale.extra_fee), payment: String(value(sale.payment_method)),
    paymentState: sale.payment_status === "paid" ? "paid" : "pending",
    address: [sale.address_street,sale.address_number,sale.address_district].filter(Boolean).join(", "), district:String(value(sale.address_district)), notes:String(value(sale.notes)), operator:String(value(sale.operator_email)),
    items, batches, kitchenPending: sale.kitchen_dispatch_pending === true,
    editable:true, raw: sale,
  };
}
const externalType = order => {
  const raw = order.raw_last_payload || {};
  const t = raw._fulfillment_type;
  if (["delivery","pickup","counter_express","table"].includes(t)) return t === "counter_express" ? "counter" : t;
  if (raw.mesa || raw.numero_mesa || raw.comanda) return "table";
  if (raw.logradouro_destinatario || raw.bairro_destinatario || number(order.delivery_fee) > 0) return "delivery";
  if (number(order.origin) === 2 && /balc[aã]o express/i.test(String(order.customer_name || ""))) return "counter";
  if (number(order.origin) === 1 || number(order.origin) === 2) return "pickup";
  return "unknown";
};
export function normalizeInsta(order) {
  // Status codes 1..4 are confirmed in the current Next Delivery importer. 3 means ready, NOT delivered.
  const known = { 1:"received", 2:"preparing", 3:"ready", 4:"cancelled" };
  const status = known[number(order.status)] || "unknown";
  const raw = order.raw_last_payload || {};
  const address = [raw.logradouro_destinatario || raw.endereco_destinatario, raw.numero_destinatario, raw.bairro_destinatario].filter(Boolean).join(", ");
  return {
    key: "insta:" + order.id, id: String(order.id), externalId:String(order.order_id), storeId:order.store_id,
    source:"insta", sourceLabel: order.marketplace_id ? "Marketplace via InstaDelivery" : "InstaDelivery",
    status, rawStatus: order.status_label || order.status, number:String(order.order_id || order.id),
    type:externalType(order), table:String(value(raw.mesa,raw.numero_mesa)),
    customer:String(value(order.customer_name,"Cliente não informado")), phone:String(value(order.customer_phone)),
    time:value(order.sold_at,order.created_date), scheduled:value(order.scheduled_for),
    total:number(order.sale_value), subtotal:number(order.sale_value) - number(order.delivery_fee) + number(order.discount_value) - number(order.surcharge_value),
    deliveryFee:number(order.delivery_fee), discount:number(order.discount_value), extraFee:number(order.surcharge_value),
    payment:Array.isArray(order.payment_methods) ? order.payment_methods.map(externalPaymentLabel).join(", ") : "",
    paymentState:"unknown", address, district:String(value(raw.bairro_destinatario)),
    notes:String(value(order.notes)), operator:String(value(raw.usuario)),
    items:[], editable:false, raw:order,
  };
}
export const statusForColumn = (order) => order.status === "completed" && order.type === "table" ? "table_completed" : order.status;
export function filterBoardOrders(orders, filters = {}) {
  const { period, view, source, type, search, day, table } = /** @type {any} */ (filters);
  const yesterday = (() => { const key = localDay(day || new Date()); if (!key) return ""; const d = new Date(key + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0,10); })();
  return orders.filter(order => {
    const rowDay = localDay(order.time);
    if (period === "today" && rowDay !== localDay(day || new Date())) return false;
    if (period === "yesterday" && rowDay !== yesterday) return false;
    if (period === "scheduled" && !order.scheduled) return false;
    if (source && source !== "all" && source !== order.source) return false;
    if (type && type !== "all" && type !== order.type) return false;
    if (table && !String(order.table).toLowerCase().includes(String(table).toLowerCase())) return false;
    if (search) {
      const needle = String(search).toLocaleLowerCase("pt-BR");
      const haystack = [order.number, order.externalId, order.customer, order.phone, order.table, order.address].join(" ").toLocaleLowerCase("pt-BR");
      if (!haystack.includes(needle)) return false;
    }
    if (view === "active" && !["received","preparing","ready"].includes(order.status)) return false;
    if (view && view !== "active" && view !== "all" && statusForColumn(order) !== view) return false;
    return true;
  }).sort((a,b)=>String(b.time || "").localeCompare(String(a.time||"")));
}
export function deriveOrderAverages(orders) {
  const elapsed = (a,b) => {
    const start = orderDate(a), end = orderDate(b);
    if (!start || !end) return null;
    const diff = end.getTime() - start.getTime();
    return Number.isFinite(diff) && diff >= 0 && diff < 7*24*3600000 ? diff/60000 : null;
  };
  const avg = arr => arr.length ? Math.round(arr.reduce((sum,v)=>sum+v,0)/arr.length) : null;
  const prep = orders.filter(o=>o.source==="native").map(o=>elapsed(o.prepStartedAt,o.readyAt)).filter(v=>v!==null);
  const delivery = orders.filter(o=>o.source==="native"&&o.type==="delivery").map(o=>elapsed(o.dispatchedAt,o.completedAt)).filter(v=>v!==null);
  return { prep:avg(prep), delivery:avg(delivery) };
}

// Pure adaptation for unified Orders board. Native orders and POS only.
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
const DEFAULT_ZONE="America/Fortaleza";
const dayFormatter=new Intl.DateTimeFormat("en-US",{timeZone:DEFAULT_ZONE,year:"numeric",month:"2-digit",day:"2-digit"});
const clockFormatter=new Intl.DateTimeFormat("pt-BR",{timeZone:DEFAULT_ZONE,hour:"2-digit",minute:"2-digit",second:"2-digit"});
const dateTimeFormatter=new Intl.DateTimeFormat("pt-BR",{timeZone:DEFAULT_ZONE,dateStyle:"short",timeStyle:"short"});
const moneyFormatter=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
export const moneyBR = (value) => moneyFormatter.format(Number(value || 0));
export const asArray = (result) => Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : []);
/** @param {any} v @param {any} [fallback] */
const value = (v, fallback = "") => (v === null || v === undefined || v === "") ? fallback : v;
const number = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
const orderDate = (v) => {
  const date = v ? new Date(v) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
export function localDay(value, timeZone = DEFAULT_ZONE) {
  const date = orderDate(value);
  if (!date) return "";
  const formatter=timeZone===DEFAULT_ZONE?dayFormatter:new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"});
  const parts = formatter.formatToParts(date);
  const get = key => parts.find(part => part.type === key)?.value;
  return [get("year"), get("month"), get("day")].join("-");
}
export function orderTime(value) {
  const date = orderDate(value);
  return date ? clockFormatter.format(date) : "—";
}
export function orderDateTime(value) {
  const date = orderDate(value);
  return date ? dateTimeFormatter.format(date) : "—";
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
    key: "native:" + order.id, id: String(order.id), source: "native", sourceLabel: "Pedidos próprios",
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
    key: "pos:" + sale.id, id: String(sale.id), source: "pos", sourceLabel: "PDV / Mesas",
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
export const statusForColumn = (order) => order.status === "completed" && order.type === "table" ? "table_completed" : order.status;
export function filterBoardOrders(orders, filters = {}) {
  const { period, view, source, type, search, day, table } = /** @type {any} */ (filters);
  // Compute the reference day and normalized search only once per list.
  const useDate=period==="today"||period==="yesterday";
  let targetDay=useDate?localDay(day||new Date()):"";
  if(period==="yesterday"&&targetDay){
    const d=new Date(targetDay+"T12:00:00Z");
    d.setUTCDate(d.getUTCDate()-1);
    targetDay=d.toISOString().slice(0,10);
  }
  const needle=search?String(search).toLocaleLowerCase("pt-BR"):"";
  return orders.filter(order => {
    if (useDate && localDay(order.time)!==targetDay) return false;
    if (period === "scheduled" && !order.scheduled) return false;
    if (source && source !== "all" && source !== order.source) return false;
    if (type && type !== "all" && type !== order.type) return false;
    if (table && !String(order.table).toLowerCase().includes(String(table).toLowerCase())) return false;
    if (needle) {
      const haystack = [order.number, order.customer, order.phone, order.table, order.address].join(" ").toLocaleLowerCase("pt-BR");
      if (!haystack.includes(needle)) return false;
    }
    if (view === "active" && !["received","preparing","ready"].includes(order.status)) return false;
    if (view && view !== "active" && view !== "all" && statusForColumn(order) !== view) return false;
    return true;
  }).sort((a,b)=>String(b.time || "").localeCompare(String(a.time||"")));
}
export function countBoardStatuses(orders) {
  const counts=Object.fromEntries(Object.keys(STATUS_META).map(status=>[status,0]));
  for(const order of orders){
    const status=statusForColumn(order);
    if(Object.hasOwn(counts,status))counts[status]++;
  }
  return counts;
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

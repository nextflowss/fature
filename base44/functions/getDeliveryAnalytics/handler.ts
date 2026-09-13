import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

const clean = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
const numeric = (value: unknown) => { const n = Number(value ?? 0); return Number.isFinite(n) ? n : 0; };
const spDay = (value: unknown) => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(String(value))); }
  catch { return ""; }
};
const today = () => spDay(new Date());
const daysAgo = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return spDay(d); };
const startIso = (day: string) => `${day}T00:00:00-03:00`;
const endIso = (day: string) => `${day}T23:59:59.999-03:00`;
const isCancelled = (order: any) => Number(order?.status) === 4 || clean(order?.status_label, 120).toLowerCase().includes("cancel");
const phone = (value: unknown) => clean(value, 40).replace(/\D/g, "");
const productKey = (item: any) => clean(item?.item_id || item?.external_item_code || item?.description || `item-${item?.id}`, 500);

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "cache-control": "no-store" } }); }

function rangeFrom(body: any) {
  const period = clean(body?.period || "30d", 30);
  const now = today();
  if (period === "all") return { all: true, start: "", end: now };
  if (period === "today") return { start: now, end: now };
  if (period === "yesterday") { const d = daysAgo(1); return { start: d, end: d }; }
  if (period === "7d") return { start: daysAgo(6), end: now };
  if (period === "month") return { start: `${now.slice(0, 7)}-01`, end: now };
  if (period === "custom") {
    const a = clean(body?.start, 10); const b = clean(body?.end, 10);
    const first = a || b || now; const last = b || a || now;
    return first <= last ? { start: first, end: last } : { start: last, end: first };
  }
  return { start: daysAgo(29), end: now };
}

async function resolveOrganization(base44: any, requested: string) {
  const user = await base44.auth.me().catch(() => null);
  if (!user?.id) throw new Error("AUTH_REQUIRED");
  if (user.role !== "admin") {
    const own = clean(user.organization_id, 120);
    if (!own) throw new Error("TENANT_NOT_CONFIGURED");
    return own;
  }
  const organizationId = clean(requested, 120);
  if (!organizationId) throw new Error("ORGANIZATION_REQUIRED");
  const tenants = await base44.asServiceRole.entities.Tenant.filter({ organization_id: organizationId, active: true }, "-updated_date", 1).catch(() => []);
  if (!Array.isArray(tenants) || !tenants.length) throw new Error("TENANT_NOT_FOUND");
  return organizationId;
}

async function pagedFilter(entity: any, query: any, sort: string, maxRows = 100000) {
  const pageSize = 5000;
  const rows: any[] = [];
  let skip = 0;
  let complete = true;
  while (rows.length < maxRows) {
    const limit = Math.min(pageSize, maxRows - rows.length);
    const batch = await entity.filter(query, sort, limit, skip).catch(() => []);
    if (!Array.isArray(batch) || !batch.length) break;
    rows.push(...batch);
    skip += batch.length;
    if (batch.length < limit) break;
  }
  if (rows.length >= maxRows) {
    const probe = await entity.filter(query, sort, 1, rows.length).catch(() => []);
    complete = !Array.isArray(probe) || probe.length === 0;
  }
  return { rows, complete };
}

async function pagedByOrderIds(entity: any, organizationId: string, orderIds: string[], sort: string, maxRows = 100000) {
  const ids = [...new Set(orderIds.filter(Boolean))];
  const rows: any[] = [];
  let complete = true;
  for (let index = 0; index < ids.length && rows.length < maxRows; index += 500) {
    const chunk = ids.slice(index, index + 500);
    const result = await pagedFilter(entity, { organization_id: organizationId, order_id: { $in: chunk } }, sort, maxRows - rows.length);
    rows.push(...result.rows);
    if (!result.complete) complete = false;
  }
  if (ids.length && rows.length >= maxRows) complete = false;
  return { rows, complete };
}

async function rangeOrders(entities: any, organizationId: string, range: any) {
  const query: any = { organization_id: organizationId };
  if (!range.all) query.sold_at = { $gte: startIso(range.start), $lte: endIso(range.end) };
  return await pagedFilter(entities.InstaOrder, query, "-sold_at");
}

async function productAnalytics(entities: any, organizationId: string, range: any) {
  const orderResult = await rangeOrders(entities, organizationId, range);
  const orders = orderResult.rows;
  const validOrders = orders.filter((o: any) => !isCancelled(o) && numeric(o.sale_value) > 0);
  const orderById = new Map(validOrders.map((o: any) => [clean(o.order_id, 120), o]));
  const ids = [...orderById.keys()];
  const itemResult = ids.length ? await pagedByOrderIds(entities.OrderItem, organizationId, ids, "-created_date") : { rows: [], complete: true };
  const items = itemResult.rows;
  const map = new Map<string, any>();
  for (const item of Array.isArray(items) ? items : []) {
    const id = clean(item.order_id, 120); const order = orderById.get(id); if (!order) continue;
    const key = productKey(item);
    const row = map.get(key) || { key, description: clean(item.description || "Item sem descrição", 500), group_name: clean(item.group_name || "Sem grupo", 240), quantity: 0, revenue: 0, order_ids: new Set<string>(), last_sold_at: null };
    row.quantity += numeric(item.quantity); row.revenue += numeric(item.total_value); row.order_ids.add(id);
    if (order.sold_at && (!row.last_sold_at || String(order.sold_at) > String(row.last_sold_at))) row.last_sold_at = order.sold_at;
    map.set(key, row);
  }
  const raw = [...map.values()];
  const totalRevenue = raw.reduce((s, r) => s + r.revenue, 0);
  const rows = raw.map((r) => ({ ...r, order_ids: [...r.order_ids], orders: r.order_ids.size, average_price: r.quantity ? r.revenue / r.quantity : 0, average_ticket: r.order_ids.size ? r.revenue / r.order_ids.size : 0, revenue_share: totalRevenue ? r.revenue / totalRevenue * 100 : 0 }));
  const byRevenue = [...rows].sort((a, b) => b.revenue - a.revenue);
  const quantity = rows.reduce((s, r) => s + r.quantity, 0);
  const occurrences = rows.reduce((s, r) => s + r.orders, 0);
  const champion = byRevenue[0] || null;
  const top5Revenue = byRevenue.slice(0, 5).reduce((s, r) => s + r.revenue, 0);
  return { rows, groups: [...new Set(rows.map((r) => r.group_name))].sort((a: string, b: string) => a.localeCompare(b, "pt-BR")), summary: { revenue: totalRevenue, quantity, products: rows.length, averageTicket: occurrences ? totalRevenue / occurrences : 0, champion, top5: byRevenue.slice(0, 5), top5Share: totalRevenue ? top5Revenue / totalRevenue * 100 : 0 }, completeness: { complete: orderResult.complete && itemResult.complete, orders: orderResult.complete, items: itemResult.complete } };
}

async function customerAnalytics(entities: any, organizationId: string, range: any) {
  const periodResult = await rangeOrders(entities, organizationId, range);
  const periodOrders = periodResult.rows;
  const historyResult = range.all ? periodResult : await pagedFilter(entities.InstaOrder, { organization_id: organizationId }, "sold_at");
  const allOrders = historyResult.rows;
  const firstByPhone = new Map<string, string>();
  for (const order of Array.isArray(allOrders) ? allOrders : []) {
    const p = phone(order.customer_phone); if (!p) continue; const sold = clean(order.sold_at, 80); if (!firstByPhone.has(p) || sold < String(firstByPhone.get(p))) firstByPhone.set(p, sold);
  }
  const map = new Map<string, any>();
  for (const order of Array.isArray(periodOrders) ? periodOrders : []) {
    const p = phone(order.customer_phone); const name = clean(order.customer_name, 240);
    if (!p || p === "11111111111" || /balc[aã]o\s*express/i.test(name)) continue;
    const row = map.get(p) || { id: `customer:${p}`, phone: p, name: name || "Cliente sem nome", orders_count: 0, cancelled_count: 0, total_spent: 0, last_order_at: null };
    if (isCancelled(order)) row.cancelled_count += 1; else { row.orders_count += 1; row.total_spent += numeric(order.sale_value); }
    if (order.sold_at && (!row.last_order_at || String(order.sold_at) > String(row.last_order_at))) row.last_order_at = order.sold_at;
    map.set(p, row);
  }
  const rows = [...map.values()].map((r) => {
    const first = firstByPhone.get(r.phone) || "";
    const isNew = range.all ? true : Boolean(first && spDay(first) >= range.start && spDay(first) <= range.end);
    return { ...r, average_ticket: r.orders_count ? r.total_spent / r.orders_count : 0, is_new: isNew, relationship: r.orders_count >= 5 ? "Frequente" : r.orders_count >= 2 ? "Recorrente" : "Novo" };
  });
  const active = rows.filter((r) => r.orders_count > 0);
  const totalRevenue = active.reduce((s, r) => s + r.total_spent, 0); const totalOrders = active.reduce((s, r) => s + r.orders_count, 0);
  const byOrders = [...active].sort((a, b) => b.orders_count - a.orders_count || b.total_spent - a.total_spent);
  const byValue = [...active].sort((a, b) => b.total_spent - a.total_spent || b.orders_count - a.orders_count);
  const recurring = active.filter((r) => r.orders_count >= 2).length;
  return { rows, insights: { total: active.length, recurring, recurrenceRate: active.length ? recurring / active.length * 100 : 0, newCustomers: active.filter((r) => r.is_new).length, averagePerCustomer: active.length ? totalRevenue / active.length : 0, averageTicket: totalOrders ? totalRevenue / totalOrders : 0, topOrders: byOrders[0] || null, topValue: byValue[0] || null }, completeness: { complete: periodResult.complete && historyResult.complete, period: periodResult.complete, history: historyResult.complete } };
}

async function productDetail(entities: any, organizationId: string, key: string, orderIds: string[]) {
  const ids = orderIds.slice(0, 500);
  if (!ids.length) return [];
  const [orders, items] = await Promise.all([
    entities.InstaOrder.filter({ organization_id: organizationId, order_id: { $in: ids } }, "-sold_at", 500).catch(() => []),
    entities.OrderItem.filter({ organization_id: organizationId, order_id: { $in: ids } }, "-created_date", 5000).catch(() => []),
  ]);
  const itemsByOrder = new Map<string, any[]>();
  for (const item of Array.isArray(items) ? items : []) { if (productKey(item) !== key) continue; const id = clean(item.order_id, 120); const list = itemsByOrder.get(id) || []; list.push(item); itemsByOrder.set(id, list); }
  return (Array.isArray(orders) ? orders : []).filter((o: any) => !isCancelled(o)).map((order: any) => { const lines = itemsByOrder.get(clean(order.order_id, 120)) || []; return { order, quantity: lines.reduce((s, i) => s + numeric(i.quantity), 0), revenue: lines.reduce((s, i) => s + numeric(i.total_value), 0) }; }).filter((r: any) => r.quantity || r.revenue);
}

export async function handleRequest(req: Request) {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const base44 = createClientFromRequest(req); let body: any;
  try { body = await req.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }
  try {
    const organizationId = await resolveOrganization(base44, clean(body?.organization_id, 120));
    const entities = base44.asServiceRole.entities; const mode = clean(body?.mode || "products", 40);
    if (mode === "product_detail") return json({ ok: true, history: await productDetail(entities, organizationId, clean(body?.key, 500), Array.isArray(body?.order_ids) ? body.order_ids.map((v: any) => clean(v, 120)).filter(Boolean) : []) });
    const range = rangeFrom(body);
    if (mode === "products") return json({ ok: true, range, products: await productAnalytics(entities, organizationId, range) });
    if (mode === "customers") return json({ ok: true, range, customers: await customerAnalytics(entities, organizationId, range) });
    return json({ error: "INVALID_MODE" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "ANALYTICS_FAILED";
    return json({ ok: false, error: message }, message === "AUTH_REQUIRED" ? 401 : 500);
  }
}

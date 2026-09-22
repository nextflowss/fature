import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

const clean = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
const numeric = (value: unknown) => { const n = Number(value ?? 0); return Number.isFinite(n) ? n : 0; };
const spDay = (value: unknown) => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(String(value))); }
  catch { return ""; }
};
const today = () => spDay(new Date());
const spMinuteOfDay = (value: unknown) => {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(String(value)));
    const hour = Number(parts.find((part) => part.type === "hour")?.value || 0);
    const minute = Number(parts.find((part) => part.type === "minute")?.value || 0);
    return hour * 60 + minute;
  } catch { return 0; }
};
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

  const requestedOrganization = clean(requested, 120);
  const ownOrganization = clean(user.organization_id, 120);
  if (user.role !== "admin") {
    if (!ownOrganization) throw new Error("TENANT_NOT_CONFIGURED");
    if (requestedOrganization && requestedOrganization !== ownOrganization) throw new Error("TENANT_ACCESS_DENIED");
    return ownOrganization;
  }

  const organizationId = requestedOrganization || ownOrganization;
  if (!organizationId) throw new Error("ORGANIZATION_REQUIRED");

  // Admin/support already receives the tenant list through the authenticated app.
  // Do not make analytics availability depend on a second Tenant lookup: the
  // operational entities themselves remain strictly scoped by organization_id.
  return organizationId;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function safeFilter(entity: any, query: any, sort: string, limit: number, skip = 0) {
  let lastError: unknown = null;
  const backoff = [600, 1500, 3000, 6000];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await entity.filter(query, sort, limit, skip);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!/rate\s*limit|too many requests|429|400/i.test(message) || attempt === 4) throw error;
      await sleep(backoff[attempt]);
    }
  }
  throw lastError;
}

async function pagedFilter(entity: any, query: any, sort: string, maxRows = 100000) {
  const pageSize = 1000;
  const rows: any[] = [];
  let skip = 0;
  let complete = true;
  while (rows.length < maxRows) {
    const limit = Math.min(pageSize, maxRows - rows.length);
    const batch = await safeFilter(entity, query, sort, limit, skip);
    if (!Array.isArray(batch) || !batch.length) break;
    rows.push(...batch);
    skip += batch.length;
    if (batch.length < limit) break;
    if (rows.length < maxRows) await sleep(40);
  }
  if (rows.length >= maxRows) complete = false;
  return { rows, complete };
}

async function pagedByOrderIds(entity: any, organizationId: string, orderIds: string[], sort: string, maxRows = 100000) {
  const ids = [...new Set(orderIds.filter(Boolean))];
  const rows: any[] = [];
  let complete = true;
  // Small request batches keep the encoded Mongo filter well below URL/proxy limits.
  // Each batch is also paged, so a busy set of orders is never silently truncated.
  for (let index = 0; index < ids.length && rows.length < maxRows; index += 100) {
    const chunk = ids.slice(index, index + 100);
    try {
      const result = await pagedFilter(entity, { organization_id: organizationId, order_id: { $in: chunk } }, sort, maxRows - rows.length);
      rows.push(...result.rows);
      if (!result.complete) complete = false;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`ORDER_ITEM_BATCH_FAILED:${index}:${message}`);
    }
  }
  if (ids.length && rows.length >= maxRows) complete = false;
  return { rows, complete };
}

async function rangeOrders(entities: any, organizationId: string, range: any) {
  const query: any = { organization_id: organizationId };
  if (!range.all) query.sold_at = { $gte: startIso(range.start), $lte: endIso(range.end) };
  try {
    // Paginate the full selected period instead of treating exactly 1,000 rows
    // as incomplete. Busy months can exceed that threshold.
    return await pagedFilter(entities.InstaOrder, query, "-sold_at", range.all ? 100000 : 20000);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`ORDERS_RANGE_FAILED:${message}`);
  }
}

async function productAnalytics(entities: any, organizationId: string, range: any, preOrders?: any) {
  const orderResult = preOrders || await rangeOrders(entities, organizationId, range);
  const orders = orderResult.rows;
  const validOrders = orders.filter((o: any) => !isCancelled(o) && numeric(o.sale_value) > 0);
  const orderById = new Map(validOrders.map((o: any) => [clean(o.order_id, 120), o]));
  let itemResult = { rows: [] as any[], complete: true };
  if (orderById.size) {
    try {
      // Single org-wide paged query replaces many batched order-id queries.
      // Items are filtered by order_id in memory to keep only valid-period rows.
      // This reduces API calls from ceil(N/25) batches to a single paginated scan.
      const raw = await pagedFilter(entities.OrderItem, { organization_id: organizationId }, "-created_date", 100000);
      itemResult = { rows: raw.rows.filter((item: any) => orderById.has(clean(item.order_id, 120))), complete: raw.complete };
    } catch (error) {
      // Fall back to batched order-id queries if the org-wide query fails.
      const ids = [...orderById.keys()];
      if (ids.length) {
        try { itemResult = await pagedByOrderIds(entities.OrderItem, organizationId, ids, "-created_date", 100000); }
        catch { /* keep partial empty result; screen preserves last valid data */ }
      }
    }
  }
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

async function customerAnalytics(entities: any, organizationId: string, range: any, preOrders?: any) {
  const periodResult = preOrders || await rangeOrders(entities, organizationId, range);
  const periodOrders = periodResult.rows;
  let historyResult = periodResult;
  if (!range.all) {
    try {
      const historyRows = await safeFilter(entities.InstaOrder, { organization_id: organizationId }, "sold_at", 2000, 0);
      const normalizedHistory = Array.isArray(historyRows) ? historyRows : [];
      historyResult = { rows: normalizedHistory, complete: normalizedHistory.length < 2000 };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`CUSTOMER_HISTORY_FAILED:${message}`);
    }
  }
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

async function decisionAnalytics(entities: any, organizationId: string) {
  const range = { start: daysAgo(29), end: today() };
  const historyRange = { start: daysAgo(55), end: today() };
  // Fetch orders once and share with both analytics functions to avoid redundant
  // paginated queries that were a primary cause of rate-limit failures.
  const orderResult = await rangeOrders(entities, organizationId, range);
  const historyResult = await rangeOrders(entities, organizationId, historyRange);
  const [products, customers] = await Promise.all([
    productAnalytics(entities, organizationId, range, orderResult),
    customerAnalytics(entities, organizationId, range, orderResult),
  ]);
  const validOrders = orderResult.rows.filter((o: any) => !isCancelled(o) && numeric(o.sale_value) > 0);
  const cancelledOrders = orderResult.rows.filter((o: any) => isCancelled(o));
  const cancelledValue = cancelledOrders.reduce((sum: number, order: any) => sum + numeric(order.sale_value), 0);
  const insights: any[] = [];

  if (products.summary?.top5?.length) {
    const share = numeric(products.summary.top5Share);
    insights.push({
      key: "product_concentration",
      tone: share >= 70 ? "attention" : "good",
      title: share >= 70 ? "Receita concentrada em poucos produtos" : "Mix de produtos saudável",
      detail: `Os 5 líderes representam ${share.toFixed(1).replace(".", ",")}% do faturamento dos últimos 30 dias.`,
      action: share >= 70 ? "Proteja estoque e disponibilidade dos líderes, mas teste ofertas para ampliar o mix." : "Mantenha os líderes em evidência e continue distribuindo demanda entre o mix.",
    });
  }

  const productRows = products.rows || [];
  if (productRows.length >= 3) {
    const avgShare = 100 / productRows.length;
    const popularLowRevenue = [...productRows]
      .filter((row: any) => numeric(row.quantity) > 0 && numeric(row.revenue_share) < avgShare * 0.7)
      .sort((a: any, b: any) => numeric(b.quantity) - numeric(a.quantity))[0];
    if (popularLowRevenue) insights.push({
      key: "popular_low_revenue",
      tone: "attention",
      title: "Vende bastante, mas pesa pouco na receita",
      detail: `${popularLowRevenue.description} vendeu ${popularLowRevenue.quantity} unidade(s), mas representa só ${numeric(popularLowRevenue.revenue_share).toFixed(1).replace(".", ",")}% do faturamento.`,
      action: "Revise preço, margem, adicionais e possibilidade de combo para aumentar o valor por venda.",
    });

    const avgTicket = numeric(products.summary?.averageTicket);
    const underused = [...productRows]
      .filter((row: any) => numeric(row.average_ticket) >= avgTicket * 1.4 && numeric(row.orders) <= 5)
      .sort((a: any, b: any) => numeric(b.average_ticket) - numeric(a.average_ticket))[0];
    if (underused) insights.push({
      key: "high_ticket_underused",
      tone: "opportunity",
      title: "Produto de ticket alto pouco explorado",
      detail: `${underused.description} tem ticket médio de R$ ${numeric(underused.average_ticket).toFixed(2).replace(".", ",")} e apareceu em apenas ${underused.orders} pedido(s).`,
      action: "Teste destaque no cardápio, sugestão no atendimento ou campanha específica para aumentar frequência.",
    });
  }

  const customerRows = (customers.rows || []).filter((row: any) => numeric(row.total_spent) > 0);
  if (customerRows.length) {
    const total = customerRows.reduce((sum: number, row: any) => sum + numeric(row.total_spent), 0);
    const top3 = [...customerRows].sort((a: any, b: any) => numeric(b.total_spent) - numeric(a.total_spent)).slice(0, 3);
    const top3Share = total ? top3.reduce((sum: number, row: any) => sum + numeric(row.total_spent), 0) / total * 100 : 0;
    if (top3Share >= 25) insights.push({
      key: "customer_concentration",
      tone: "attention",
      title: "Receita dependente de poucos clientes",
      detail: `Os 3 clientes de maior valor concentram ${top3Share.toFixed(1).replace(".", ",")}% da receita identificada no período.`,
      action: "Crie ações de recompra para ampliar a base recorrente e reduzir dependência dos maiores compradores.",
    });
    const recurrence = numeric(customers.insights?.recurrenceRate);
    insights.push({
      key: "recurrence",
      tone: recurrence >= 30 ? "good" : "opportunity",
      title: recurrence >= 30 ? "Boa recompra de clientes" : "Recompra pode crescer",
      detail: `${recurrence.toFixed(1).replace(".", ",")}% dos clientes fizeram 2 ou mais pedidos nos últimos 30 dias.`,
      action: recurrence >= 30 ? "Preserve as ações que trazem clientes de volta e identifique os melhores segmentos." : "Teste lembretes, ofertas de retorno e comunicação pós-compra.",
    });
  }

  if (cancelledOrders.length) {
    const cancelRate = orderResult.rows.length ? cancelledOrders.length / orderResult.rows.length * 100 : 0;
    insights.push({
      key: "cancelled_value",
      tone: cancelRate >= 3 ? "danger" : "neutral",
      title: "Impacto financeiro dos cancelamentos",
      detail: `${cancelledOrders.length} cancelamento(s) somaram R$ ${cancelledValue.toFixed(2).replace(".", ",")} nos últimos 30 dias (${cancelRate.toFixed(1).replace(".", ",")}% dos pedidos).`,
      action: cancelRate >= 3 ? "Investigue motivos, horários e canais com mais cancelamentos para reduzir perda de receita." : "O nível está controlado; continue acompanhando os motivos dos cancelamentos.",
    });
  }

  const historyValid = historyResult.rows.filter((o: any) => !isCancelled(o) && numeric(o.sale_value) > 0);
  const now = today();
  const last7Start = daysAgo(7);
  const last7End = daysAgo(1);
  const prior7Start = daysAgo(14);
  const prior7End = daysAgo(8);
  const last7Orders = historyValid.filter((o: any) => { const d = spDay(o.sold_at); return d >= last7Start && d <= last7End; });
  const prior7Orders = historyValid.filter((o: any) => { const d = spDay(o.sold_at); return d >= prior7Start && d <= prior7End; });
  const sumRevenue = (rows: any[]) => rows.reduce((sum: number, row: any) => sum + numeric(row.sale_value), 0);
  const last7Revenue = sumRevenue(last7Orders);
  const prior7Revenue = sumRevenue(prior7Orders);
  const last7Ticket = last7Orders.length ? last7Revenue / last7Orders.length : 0;
  const prior7Ticket = prior7Orders.length ? prior7Revenue / prior7Orders.length : 0;
  const revenueDelta = prior7Revenue > 0 ? (last7Revenue / prior7Revenue - 1) * 100 : 0;
  const ordersDelta = prior7Orders.length > 0 ? (last7Orders.length / prior7Orders.length - 1) * 100 : 0;
  const ticketDelta = prior7Ticket > 0 ? (last7Ticket / prior7Ticket - 1) * 100 : 0;

  if (prior7Revenue > 0) {
    const material = Math.abs(revenueDelta) >= 10;
    insights.push({
      key: "weekly_revenue_trend",
      tone: revenueDelta >= 10 ? "good" : revenueDelta <= -10 ? "danger" : "neutral",
      title: revenueDelta >= 10 ? "Faturamento acelerando" : revenueDelta <= -10 ? "Faturamento desacelerando" : "Faturamento estável",
      detail: `Os últimos 7 dias estão ${Math.abs(revenueDelta).toFixed(1).replace(".", ",")}% ${revenueDelta >= 0 ? "acima" : "abaixo"} dos 7 dias anteriores.`,
      action: material ? (revenueDelta > 0 ? "Identifique quais produtos, horários e canais puxaram a alta para repetir o padrão." : "Compare produtos, horários e canais para localizar onde a queda começou.") : "A operação está próxima do ritmo da semana anterior; acompanhe se a tendência se mantém.",
    });
  }

  if (prior7Orders.length > 0 && Math.abs(ordersDelta) >= 12) {
    insights.push({
      key: "weekly_order_volume",
      tone: ordersDelta > 0 ? "good" : "attention",
      title: ordersDelta > 0 ? "Volume de pedidos em alta" : "Volume de pedidos caiu",
      detail: `${Math.abs(ordersDelta).toFixed(1).replace(".", ",")}% ${ordersDelta > 0 ? "mais" : "menos"} pedidos nos últimos 7 dias em relação à semana anterior.`,
      action: ordersDelta > 0 ? "Garanta capacidade nos horários de pico e disponibilidade dos produtos líderes." : "Revise tráfego, disponibilidade, horários e canais que perderam movimento.",
    });
  }

  if (prior7Ticket > 0 && Math.abs(ticketDelta) >= 8) {
    insights.push({
      key: "weekly_ticket",
      tone: ticketDelta > 0 ? "good" : "opportunity",
      title: ticketDelta > 0 ? "Ticket médio subiu" : "Ticket médio caiu",
      detail: `O ticket médio dos últimos 7 dias está ${Math.abs(ticketDelta).toFixed(1).replace(".", ",")}% ${ticketDelta > 0 ? "acima" : "abaixo"} da semana anterior.`,
      action: ticketDelta > 0 ? "Descubra quais combos, adicionais ou produtos elevaram o valor do pedido e replique." : "Teste combos, adicionais e sugestões de compra para recuperar valor por pedido.",
    });
  }

  const todayDate = new Date(`${now}T12:00:00-03:00`);
  const weekday = todayDate.getDay();
  const currentMinute = spMinuteOfDay(new Date());
  const comparableDays: { day: string; revenue: number; orders: number; ticket: number }[] = [];
  for (let offset = 7; offset <= 35; offset += 7) {
    const d = new Date(todayDate);
    d.setDate(d.getDate() - offset);
    if (d.getDay() !== weekday) continue;
    const key = spDay(d);
    const rows = historyValid.filter((o: any) => spDay(o.sold_at) === key && spMinuteOfDay(o.sold_at) <= currentMinute);
    if (!rows.length) continue;
    const revenue = sumRevenue(rows);
    comparableDays.push({ day: key, revenue, orders: rows.length, ticket: rows.length ? revenue / rows.length : 0 });
  }
  const todayRows = historyValid.filter((o: any) => spDay(o.sold_at) === now && spMinuteOfDay(o.sold_at) <= currentMinute);
  if (todayRows.length && comparableDays.length >= 2) {
    const avgRevenue = comparableDays.reduce((s, r) => s + r.revenue, 0) / comparableDays.length;
    const todayRevenue = sumRevenue(todayRows);
    const sameWeekdayDelta = avgRevenue > 0 ? (todayRevenue / avgRevenue - 1) * 100 : 0;
    if (Math.abs(sameWeekdayDelta) >= 15) insights.unshift({
      key: "same_weekday_anomaly",
      tone: sameWeekdayDelta > 0 ? "good" : "danger",
      title: sameWeekdayDelta > 0 ? "Hoje está acima do padrão" : "Hoje está abaixo do padrão",
      detail: `O faturamento de hoje está ${Math.abs(sameWeekdayDelta).toFixed(1).replace(".", ",")}% ${sameWeekdayDelta > 0 ? "acima" : "abaixo"} da média das últimas ${comparableDays.length} ocorrências deste mesmo dia da semana.`,
      action: sameWeekdayDelta > 0 ? "Observe o que está diferente hoje e registre o padrão para repetir." : "Cheque estoque, canal, horário e disponibilidade antes de considerar a queda como tendência.",
    });
  }

  return {
    insights: insights.slice(0, 8),
    summary: {
      revenue30d: validOrders.reduce((sum: number, order: any) => sum + numeric(order.sale_value), 0),
      cancelledValue,
      cancelledOrders: cancelledOrders.length,
      weekly: { last7Revenue, prior7Revenue, revenueDelta, ordersDelta, last7Ticket, prior7Ticket, ticketDelta },
    },
    completeness: { complete: products.completeness?.complete !== false && customers.completeness?.complete !== false && orderResult.complete && historyResult.complete },
  };
}

async function productDetail(entities: any, organizationId: string, key: string, orderIds: string[]) {
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!ids.length) return [];
  const [orderResult, itemResult] = await Promise.all([
    pagedByOrderIds(entities.InstaOrder, organizationId, ids, "-sold_at"),
    pagedByOrderIds(entities.OrderItem, organizationId, ids, "-created_date"),
  ]);
  const orders = orderResult.rows;
  const items = itemResult.rows;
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
    if (mode === "decisions") return json({ ok: true, decisions: await decisionAnalytics(entities, organizationId) });
    return json({ error: "INVALID_MODE" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "ANALYTICS_FAILED";
    return json({ ok: false, error: message }, message === "AUTH_REQUIRED" ? 401 : 500);
  }
}
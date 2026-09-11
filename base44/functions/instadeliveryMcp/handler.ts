import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

const PROTOCOL_VERSION = "2025-06-18";

const clean = (value: unknown, max = 1000) => String(value ?? "").trim().slice(0, max);
const numeric = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const limitValue = (value: unknown, fallback = 20, max = 100) => Math.max(1, Math.min(max, Math.trunc(numeric(value) || fallback)));

function legacyConfig() {
  return {
    organizationId: clean(Deno.env.get("ORGANIZATION_ID"), 120),
    storeId: Math.trunc(numeric(Deno.env.get("INSTADELIVERY_STORE_ID"))),
    token: clean(Deno.env.get("INSTADELIVERY_MCP_TOKEN"), 500),
  };
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return diff === 0;
}

function providedCredential(req: Request) {
  const header = clean(req.headers.get("authorization"), 1000);
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const query = clean(new URL(req.url).searchParams.get("key"), 500);
  return bearer || query;
}

async function resolveConfig(req: Request, base44: any) {
  const provided = providedCredential(req);
  if (!provided) return null;
  const rows = await base44.asServiceRole.entities.IntegrationCredential.filter({ mcp_token: provided, active: true }, "-updated_date", 2).catch(() => []);
  const credential = Array.isArray(rows) ? rows[0] : null;
  if (credential?.organization_id && credential?.store_id) {
    return { organizationId: clean(credential.organization_id, 120), storeId: Math.trunc(numeric(credential.store_id)), mode: "tenant" };
  }
  const legacy = legacyConfig();
  if (legacy.organizationId && legacy.storeId && legacy.token && constantTimeEqual(provided, legacy.token)) {
    return { organizationId: legacy.organizationId, storeId: legacy.storeId, mode: "legacy" };
  }
  return null;
}

function headers(extra: Record<string, string> = {}) {
  return {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "cache-control": "no-store",
    ...extra,
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: headers() });
}

function rpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}
function rpcError(id: unknown, code: number, message: string, data?: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data === undefined ? {} : { data }) } };
}
function textResult(data: unknown, message?: string) {
  return {
    structuredContent: data,
    content: [{ type: "text", text: message || JSON.stringify(data) }],
  };
}
function toolError(message: string, code = "TOOL_ERROR") {
  return {
    isError: true,
    structuredContent: { error: code, message },
    content: [{ type: "text", text: message }],
  };
}

function spDay(value: unknown) {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date(String(value)));
  } catch { return ""; }
}
function todayKey(offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86400000);
  return spDay(date);
}
function rangeFrom(args: any) {
  const period = clean(args?.period || "today", 30);
  if (period === "today") return { start: todayKey(), end: todayKey(), label: "hoje" };
  if (period === "yesterday") return { start: todayKey(-1), end: todayKey(-1), label: "ontem" };
  if (period === "7d") return { start: todayKey(-6), end: todayKey(), label: "últimos 7 dias" };
  if (period === "30d") return { start: todayKey(-29), end: todayKey(), label: "últimos 30 dias" };
  if (period === "month") {
    const today = todayKey();
    return { start: today.slice(0, 7) + "-01", end: today, label: "mês atual" };
  }
  const start = clean(args?.start_date, 10);
  const end = clean(args?.end_date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start > end) {
    throw new Error("INVALID_DATE_RANGE");
  }
  return { start, end, label: `${start} a ${end}` };
}
function within(value: unknown, range: { start: string; end: string }) {
  const day = spDay(value);
  return Boolean(day) && day >= range.start && day <= range.end;
}
function normalizedPhone(value: unknown) {
  return clean(value, 30).replace(/\D/g, "");
}
function isCancelled(order: any) {
  return Number(order?.status) === 4 || clean(order?.status_label, 120).toLowerCase().includes("cancel");
}
function statusLabel(status: unknown, label?: unknown) {
  const known: Record<number, string> = {
    1: "Recebido",
    2: "Aceito / em preparação",
    3: "Pronto",
    4: "Cancelado",
  };
  return known[Number(status)] || clean(label, 120) || `Status ${status ?? "—"}`;
}
function originLabel(origin: unknown, marketplaceId?: unknown) {
  const marketplace = clean(marketplaceId, 160);
  if (marketplace) return `Marketplace ${marketplace}`;
  const code = Number(origin);
  const known: Record<number, string> = {
    1: "Cardápio online",
    2: "PDV / lançamento manual",
    99: "Teste / origem não mapeada",
  };
  return known[code] || (Number.isFinite(code) ? `Origem não mapeada (${code})` : "Origem não informada");
}
function publicOrder(order: any) {
  return {
    order_id: clean(order?.order_id, 120),
    status: order?.status ?? null,
    status_label: statusLabel(order?.status, order?.status_label),
    cancelled: isCancelled(order),
    sold_at: order?.sold_at || null,
    sale_value: numeric(order?.sale_value),
    discount_value: numeric(order?.discount_value),
    surcharge_value: numeric(order?.surcharge_value),
    delivery_fee: numeric(order?.delivery_fee),
    customer_name: clean(order?.customer_name, 240),
    customer_phone: normalizedPhone(order?.customer_phone),
    origin: order?.origin ?? null,
    origin_label: originLabel(order?.origin, order?.marketplace_id),
    delivery_responsible: order?.delivery_responsible ?? null,
    scheduled_for: clean(order?.scheduled_for, 240),
    city: clean(order?.city, 180),
    notes: clean(order?.notes, 1500),
  };
}
function publicItem(item: any) {
  return {
    item_id: clean(item?.item_id, 120),
    external_item_code: clean(item?.external_item_code, 120),
    description: clean(item?.description, 500),
    group: clean(item?.group_name, 240),
    quantity: numeric(item?.quantity),
    unit_value: numeric(item?.unit_value),
    total_value: numeric(item?.total_value),
  };
}
function sourceUrl(req: Request, type: string, id: string) {
  const url = new URL(req.url);
  return `${url.origin}/?source=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;
}

const readAnnotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

const tools = [
  {
    name: "sales_summary",
    title: "Resumo de vendas",
    description: "Calcula receita líquida, pedidos válidos, cancelamentos, ticket médio, descontos e taxas do período. Pedidos cancelados não entram na receita.",
    inputSchema: { type: "object", properties: {
      period: { type: "string", enum: ["today", "yesterday", "7d", "30d", "month", "custom"], default: "today" },
      start_date: { type: "string", description: "YYYY-MM-DD, obrigatório quando period=custom." },
      end_date: { type: "string", description: "YYYY-MM-DD, obrigatório quando period=custom." },
    }, additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "list_orders",
    title: "Listar pedidos",
    description: "Lista pedidos reais recebidos do InstaDelivery, com filtros de período, status e telefone.",
    inputSchema: { type: "object", properties: {
      period: { type: "string", enum: ["today", "yesterday", "7d", "30d", "month", "custom"], default: "today" },
      start_date: { type: "string" }, end_date: { type: "string" },
      status: { type: "integer" }, customer_phone: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
    }, additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "get_order",
    title: "Consultar pedido",
    description: "Retorna um pedido pelo ID do InstaDelivery, incluindo itens, pagamentos e histórico de status registrado.",
    inputSchema: { type: "object", properties: {
      order_id: { type: "string", minLength: 1 },
    }, required: ["order_id"], additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "find_customer",
    title: "Localizar cliente",
    description: "Localiza um cliente pelo telefone e resume quantidade de pedidos, total comprado e último pedido.",
    inputSchema: { type: "object", properties: {
      phone: { type: "string", minLength: 8 },
    }, required: ["phone"], additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "customer_history",
    title: "Histórico do cliente",
    description: "Lista os pedidos anteriores do cliente identificado pelo telefone. Use para responder sobre último pedido ou recorrência.",
    inputSchema: { type: "object", properties: {
      phone: { type: "string", minLength: 8 },
      limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
    }, required: ["phone"], additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "top_products",
    title: "Produtos mais vendidos",
    description: "Classifica produtos por quantidade vendida e faturamento no período.",
    inputSchema: { type: "object", properties: {
      period: { type: "string", enum: ["today", "yesterday", "7d", "30d", "month", "custom"], default: "30d" },
      start_date: { type: "string" }, end_date: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
    }, additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "sales_by_payment_method",
    title: "Vendas por pagamento",
    description: "Agrupa valores recebidos por código de forma de pagamento no período.",
    inputSchema: { type: "object", properties: {
      period: { type: "string", enum: ["today", "yesterday", "7d", "30d", "month", "custom"], default: "30d" },
      start_date: { type: "string" }, end_date: { type: "string" },
    }, additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "search",
    title: "Pesquisar dados do InstaDelivery",
    description: "Pesquisa pedidos, clientes e produtos por texto para compatibilidade com pesquisa e conhecimento conectado.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", minLength: 1 },
    }, required: ["query"], additionalProperties: false },
    annotations: readAnnotations,
  },
  {
    name: "fetch",
    title: "Abrir resultado",
    description: "Abre um resultado retornado por search usando seu identificador estável.",
    inputSchema: { type: "object", properties: {
      id: { type: "string", minLength: 1 },
    }, required: ["id"], additionalProperties: false },
    annotations: readAnnotations,
  },
];

async function scopedData(base44: any, organizationId: string, storeId: number) {
  const entities = base44.asServiceRole.entities;
  const query = { organization_id: organizationId, store_id: storeId };
  const [orders, items, payments, customers, history] = await Promise.all([
    entities.InstaOrder.filter(query, "-sold_at", 5000),
    entities.OrderItem.filter(query, "-created_date", 5000),
    entities.OrderPayment.filter(query, "-created_date", 5000),
    entities.Customer.filter(query, "-last_order_at", 5000),
    entities.OrderStatusHistory.filter(query, "-event_at", 5000),
  ]);
  return {
    orders: Array.isArray(orders) ? orders : [],
    items: Array.isArray(items) ? items : [],
    payments: Array.isArray(payments) ? payments : [],
    customers: Array.isArray(customers) ? customers : [],
    history: Array.isArray(history) ? history : [],
  };
}

async function callTool(req: Request, name: string, args: any, base44: any, organizationId: string, storeId: number) {
  const data = await scopedData(base44, organizationId, storeId);

  if (name === "sales_summary") {
    const range = rangeFrom(args);
    const allOrders = data.orders.filter((order: any) => within(order.sold_at, range));
    const cancelledOrders = allOrders.filter(isCancelled);
    const validOrders = allOrders.filter((order: any) => !isCancelled(order));
    const netSales = validOrders.reduce((sum: number, order: any) => sum + numeric(order.sale_value), 0);
    const cancelledValue = cancelledOrders.reduce((sum: number, order: any) => sum + numeric(order.sale_value), 0);
    const result = {
      period: range.label, start_date: range.start, end_date: range.end,
      total_orders: allOrders.length,
      orders: validOrders.length,
      valid_orders: validOrders.length,
      cancelled_orders: cancelledOrders.length,
      cancelled_value: cancelledValue,
      gross_sales_before_cancellations: netSales + cancelledValue,
      gross_sales: netSales,
      net_sales: netSales,
      average_ticket: validOrders.length ? netSales / validOrders.length : 0,
      discounts: validOrders.reduce((sum: number, order: any) => sum + numeric(order.discount_value), 0),
      surcharges: validOrders.reduce((sum: number, order: any) => sum + numeric(order.surcharge_value), 0),
      delivery_fees: validOrders.reduce((sum: number, order: any) => sum + numeric(order.delivery_fee), 0),
      currency: "BRL",
    };
    return textResult(result, `${validOrders.length} pedidos válidos, ${cancelledOrders.length} cancelados e R$ ${netSales.toFixed(2)} de receita líquida no período ${range.label}.`);
  }

  if (name === "list_orders") {
    const range = rangeFrom(args);
    const requestedPhone = normalizedPhone(args?.customer_phone);
    let orders = data.orders.filter((order: any) => within(order.sold_at, range));
    if (args?.status !== undefined) orders = orders.filter((order: any) => Number(order.status) === Number(args.status));
    if (requestedPhone) orders = orders.filter((order: any) => normalizedPhone(order.customer_phone) === requestedPhone);
    const total = orders.length;
    const result = { period: range.label, total, orders: orders.slice(0, limitValue(args?.limit)).map(publicOrder) };
    return textResult(result, `Foram encontrados ${total} pedidos.`);
  }

  if (name === "get_order") {
    const orderId = clean(args?.order_id, 120);
    if (!orderId) return toolError("Informe o order_id.", "ORDER_ID_REQUIRED");
    const order = data.orders.find((row: any) => clean(row.order_id, 120) === orderId);
    if (!order) return toolError("Pedido não encontrado.", "ORDER_NOT_FOUND");
    const result = {
      order: publicOrder(order),
      items: data.items.filter((item: any) => clean(item.order_id, 120) === orderId).map(publicItem),
      payments: data.payments.filter((payment: any) => clean(payment.order_id, 120) === orderId).map((payment: any) => ({
        method_code: clean(payment.method_code, 40), amount: numeric(payment.amount), change_value: numeric(payment.change_value),
      })),
      status_history: data.history.filter((item: any) => clean(item.order_id, 120) === orderId).map((item: any) => ({
        status: item.status, label: statusLabel(item.status, item.status_label), event_at: item.event_at,
      })),
    };
    return textResult(result, `Pedido ${orderId} encontrado com ${result.items.length} itens.`);
  }

  if (name === "find_customer" || name === "customer_history") {
    const requestedPhone = normalizedPhone(args?.phone);
    if (requestedPhone.length < 8) return toolError("Informe um telefone válido.", "PHONE_REQUIRED");
    const customer = data.customers.find((row: any) => normalizedPhone(row.phone) === requestedPhone);
    const orders = data.orders.filter((order: any) => normalizedPhone(order.customer_phone) === requestedPhone);
    if (!customer && !orders.length) return toolError("Cliente não encontrado.", "CUSTOMER_NOT_FOUND");
    const sorted = orders.sort((a: any, b: any) => String(b.sold_at || "").localeCompare(String(a.sold_at || "")));
    if (name === "find_customer") {
      const validOrders = sorted.filter((order: any) => !isCancelled(order));
      const cancelledOrders = sorted.filter(isCancelled);
      const total = validOrders.reduce((sum: number, order: any) => sum + numeric(order.sale_value), 0);
      const result = {
        customer: { name: clean(customer?.name || sorted[0]?.customer_name, 240), phone: requestedPhone, city: clean(customer?.city, 180) },
        orders_count: validOrders.length,
        cancelled_orders: cancelledOrders.length,
        total_spent: total,
        last_order: sorted[0] ? publicOrder(sorted[0]) : null,
        last_valid_order: validOrders[0] ? publicOrder(validOrders[0]) : null,
        currency: "BRL",
      };
      return textResult(result, `Cliente encontrado com ${validOrders.length} pedidos válidos, ${cancelledOrders.length} cancelados e R$ ${total.toFixed(2)} em compras válidas.`);
    }
    const result = { customer_name: clean(customer?.name || sorted[0]?.customer_name, 240), phone: requestedPhone, total: sorted.length, orders: sorted.slice(0, limitValue(args?.limit, 10, 50)).map(publicOrder) };
    return textResult(result, `Histórico encontrado com ${sorted.length} pedidos.`);
  }

  if (name === "top_products") {
    const range = rangeFrom(args);
    const orderIds = new Set(data.orders.filter((order: any) => within(order.sold_at, range) && !isCancelled(order)).map((order: any) => clean(order.order_id, 120)));
    const map = new Map<string, any>();
    data.items.filter((item: any) => orderIds.has(clean(item.order_id, 120))).forEach((item: any) => {
      const key = clean(item.item_id || item.external_item_code || item.description, 500);
      if (!key) return;
      const current = map.get(key) || { item_id: clean(item.item_id, 120), description: clean(item.description, 500), group: clean(item.group_name, 240), quantity: 0, revenue: 0, orders: new Set<string>() };
      current.quantity += numeric(item.quantity);
      current.revenue += numeric(item.total_value);
      current.orders.add(clean(item.order_id, 120));
      map.set(key, current);
    });
    const products = [...map.values()].map((item) => ({ ...item, orders: item.orders.size })).sort((a, b) => b.quantity - a.quantity).slice(0, limitValue(args?.limit, 10, 50));
    return textResult({ period: range.label, products, currency: "BRL" }, `Ranking com ${products.length} produtos.`);
  }

  if (name === "sales_by_payment_method") {
    const range = rangeFrom(args);
    const orderIds = new Set(data.orders.filter((order: any) => within(order.sold_at, range) && !isCancelled(order)).map((order: any) => clean(order.order_id, 120)));
    const map = new Map<string, any>();
    data.payments.filter((payment: any) => orderIds.has(clean(payment.order_id, 120))).forEach((payment: any) => {
      const code = clean(payment.method_code || "não informado", 40);
      const current = map.get(code) || { method_code: code, amount: 0, records: 0 };
      current.amount += numeric(payment.amount); current.records += 1; map.set(code, current);
    });
    const methods = [...map.values()].sort((a, b) => b.amount - a.amount);
    return textResult({ period: range.label, methods, currency: "BRL" }, `Foram encontradas ${methods.length} formas de pagamento.`);
  }

  if (name === "search") {
    const query = clean(args?.query, 200).toLowerCase();
    if (!query) return toolError("Informe a pesquisa.", "QUERY_REQUIRED");
    const results: any[] = [];
    data.orders.filter((order: any) => [order.order_id, order.customer_name, order.customer_phone].some((value) => clean(value, 500).toLowerCase().includes(query))).slice(0, 15).forEach((order: any) => results.push({
      id: `order:${clean(order.order_id, 120)}`, title: `Pedido #${clean(order.order_id, 120)} — ${clean(order.customer_name, 240)}`,
      url: sourceUrl(req, "order", clean(order.order_id, 120)),
    }));
    data.customers.filter((customer: any) => [customer.name, customer.phone].some((value) => clean(value, 500).toLowerCase().includes(query))).slice(0, 10).forEach((customer: any) => results.push({
      id: `customer:${normalizedPhone(customer.phone)}`, title: `Cliente — ${clean(customer.name, 240)}`,
      url: sourceUrl(req, "customer", normalizedPhone(customer.phone)),
    }));
    const productMap = new Map<string, any>();
    data.items.filter((item: any) => [item.description, item.group_name, item.external_item_code].some((value) => clean(value, 500).toLowerCase().includes(query))).forEach((item: any) => {
      const key = clean(item.item_id || item.external_item_code || item.description, 500);
      if (key && !productMap.has(key)) productMap.set(key, item);
    });
    [...productMap.entries()].slice(0, 10).forEach(([key, item]) => results.push({
      id: `product:${encodeURIComponent(key)}`, title: `Produto — ${clean(item.description, 500)}`,
      url: sourceUrl(req, "product", key),
    }));
    const result = { results: results.slice(0, 30) };
    return textResult(result, JSON.stringify(result));
  }

  if (name === "fetch") {
    const id = clean(args?.id, 800);
    const separator = id.indexOf(":");
    if (separator < 1) return toolError("Identificador inválido.", "INVALID_ID");
    const type = id.slice(0, separator);
    const key = decodeURIComponent(id.slice(separator + 1));
    if (type === "order") {
      const detail = await callTool(req, "get_order", { order_id: key }, base44, organizationId, storeId);
      if (detail.isError) return detail;
      const result: any = detail.structuredContent;
      const output = { id, title: `Pedido #${key}`, text: JSON.stringify(result), url: sourceUrl(req, "order", key), metadata: { type: "order" } };
      return textResult(output, JSON.stringify(output));
    }
    if (type === "customer") {
      const detail = await callTool(req, "find_customer", { phone: key }, base44, organizationId, storeId);
      if (detail.isError) return detail;
      const result: any = detail.structuredContent;
      const output = { id, title: `Cliente ${result?.customer?.name || key}`, text: JSON.stringify(result), url: sourceUrl(req, "customer", key), metadata: { type: "customer" } };
      return textResult(output, JSON.stringify(output));
    }
    if (type === "product") {
      const validOrderIds = new Set(data.orders.filter((order: any) => !isCancelled(order)).map((order: any) => clean(order.order_id, 120)));
      const matches = data.items.filter((item: any) => validOrderIds.has(clean(item.order_id, 120)) && clean(item.item_id || item.external_item_code || item.description, 500) === key);
      if (!matches.length) return toolError("Produto não encontrado em pedidos válidos.", "PRODUCT_NOT_FOUND");
      const result = { item_id: clean(matches[0].item_id, 120), description: clean(matches[0].description, 500), group: clean(matches[0].group_name, 240), occurrences: matches.length, quantity: matches.reduce((sum: number, item: any) => sum + numeric(item.quantity), 0), revenue: matches.reduce((sum: number, item: any) => sum + numeric(item.total_value), 0), currency: "BRL" };
      const output = { id, title: `Produto ${result.description}`, text: JSON.stringify(result), url: sourceUrl(req, "product", key), metadata: { type: "product" } };
      return textResult(output, JSON.stringify(output));
    }
    return toolError("Tipo de resultado inválido.", "INVALID_ID_TYPE");
  }

  return toolError("Ferramenta não encontrada.", "TOOL_NOT_FOUND");
}

async function processRpc(req: Request, request: any, base44: any, organizationId: string, storeId: number) {
  const id = request?.id;
  if (!request || request.jsonrpc !== "2.0" || typeof request.method !== "string") return rpcError(id, -32600, "Invalid Request");
  if (request.method === "notifications/initialized" || request.method === "notifications/cancelled") return null;
  if (request.method === "ping") return rpcResult(id, {});
  if (request.method === "initialize") {
    return rpcResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "next-instadelivery", title: "Next InstaDelivery", version: "1.0.0" },
      instructions: "Use apenas ferramentas de leitura. Nunca afirme que criou ou alterou pedidos no InstaDelivery. Para perguntas de vendas, use sales_summary. Para detalhes, confirme o order_id antes de usar get_order. Dados pertencem somente à loja autorizada.",
    });
  }
  if (request.method === "tools/list") return rpcResult(id, { tools });
  if (request.method === "tools/call") {
    const name = clean(request?.params?.name, 120);
    if (!tools.some((tool) => tool.name === name)) return rpcError(id, -32602, "Unknown tool");
    try {
      const result = await callTool(req, name, request?.params?.arguments || {}, base44, organizationId, storeId);
      return rpcResult(id, result);
    } catch (error) {
      const message = error instanceof Error && error.message === "INVALID_DATE_RANGE"
        ? "Período inválido. Use datas YYYY-MM-DD e mantenha início anterior ao fim."
        : "Não foi possível consultar os dados.";
      console.error("instadelivery_mcp_tool_error", { name, error: error instanceof Error ? error.message : String(error) });
      return rpcResult(id, toolError(message, error instanceof Error ? error.message : "TOOL_ERROR"));
    }
  }
  return rpcError(id, -32601, "Method not found");
}

export async function handleRequest(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers() });

  let configured;
  try { configured = config(); }
  catch {
    return json({ error: "MCP_NOT_CONFIGURED", message: "Configure ORGANIZATION_ID, INSTADELIVERY_STORE_ID e INSTADELIVERY_MCP_TOKEN." }, 503);
  }

  if (!authorized(req, configured.token)) {
    return json({ error: "UNAUTHORIZED", message: "Credencial MCP ausente ou inválida." }, 401);
  }

  if (req.method === "GET") {
    return json({ name: "Next InstaDelivery MCP", status: "ready", transport: "streamable-http", version: "1.0.0", mode: "read_only" });
  }
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  let body: any;
  try { body = await req.json(); }
  catch { return json(rpcError(null, -32700, "Parse error"), 400); }

  const base44 = createClientFromRequest(req);
  if (Array.isArray(body)) {
    const responses = (await Promise.all(body.slice(0, 25).map((item) => processRpc(req, item, base44, configured.organizationId, configured.storeId)))).filter(Boolean);
    return responses.length ? json(responses) : new Response(null, { status: 202, headers: headers() });
  }
  const response = await processRpc(req, body, base44, configured.organizationId, configured.storeId);
  return response ? json(response) : new Response(null, { status: 202, headers: headers() });
}

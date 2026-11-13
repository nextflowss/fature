import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

const clean = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
const dayKey = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const startIso = (day: string) => `${day}T00:00:00-03:00`;
const endIso = (day: string) => `${day}T23:59:59.999-03:00`;
const monthStart = () => `${dayKey().slice(0, 7)}-01`;
const daysAgo = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return dayKey(d); };

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

function normalizeRange(body: any, section: string) {
  const requestedStart = /^\d{4}-\d{2}-\d{2}$/.test(clean(body?.start, 10)) ? clean(body.start, 10) : "";
  const requestedEnd = /^\d{4}-\d{2}-\d{2}$/.test(clean(body?.end, 10)) ? clean(body.end, 10) : "";
  const today = dayKey();
  if (section === "overview") {
    const candidates = [monthStart(), daysAgo(6), requestedStart].filter(Boolean).sort();
    return { start: candidates[0], end: requestedEnd || today };
  }
  if (section === "goals") return { start: [monthStart(), daysAgo(6)].sort()[0], end: today };
  return { start: requestedStart || daysAgo(29), end: requestedEnd || today };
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
  return organizationId;
}

async function related(entity: any, organizationId: string, orderIds: string[], sort: string, limit: number) {
  if (!orderIds.length) return [];
  return entity.filter({ organization_id: organizationId, order_id: { $in: orderIds } }, sort, limit).catch(() => []);
}

export async function handleRequest(req: Request) {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const base44 = createClientFromRequest(req);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }
  const section = clean(body?.section || "overview", 30);
  if (!["overview", "orders", "finance", "goals"].includes(section)) return json({ error: "UNSUPPORTED_SECTION" }, 400);

  try {
    const organizationId = await resolveOrganization(base44, clean(body?.organization_id, 120));
    const entities = base44.asServiceRole.entities;
    const range = normalizeRange(body, section);
    const orderQuery: any = { organization_id: organizationId };
    if (!body?.all_history) orderQuery.sold_at = { $gte: startIso(range.start), $lte: endIso(range.end) };
    // A lightweight store lookup is independent of order history. Start it in
    // parallel so a slow store request cannot delay all related order reads.
    const storesPromise = entities.Store.filter({ organization_id: organizationId }, "-last_webhook_at", 10).catch(() => []);
    // A failed main query is NOT equivalent to an empty store. Return a real
    // error so the client can use its tenant-scoped fallback without showing
    // an incorrect zero-revenue dashboard.
    const orders = await entities.InstaOrder.filter(orderQuery, "-sold_at", 5000);
    const orderIds = (Array.isArray(orders) ? orders : []).map((row: any) => clean(row.order_id, 120)).filter(Boolean);

    const result: any = { stores: [], orders: Array.isArray(orders) ? orders : [], customers: [], items: [], payments: [], events: [], history: [], snapshots: [], payables: [], goals: [], credentials: [], range };

    if (section === "overview") {
      [result.snapshots, result.history, result.goals] = await Promise.all([
        related(entities.OrderStateSnapshot, organizationId, orderIds, "-last_source_event_at", 5000),
        related(entities.OrderStatusHistory, organizationId, orderIds, "-event_at", 10000),
        entities.OperationGoal.filter({ organization_id: organizationId }, "-month", 24).catch(() => []),
      ]);
    } else if (section === "orders") {
      [result.items, result.payments, result.history, result.snapshots] = await Promise.all([
        related(entities.OrderItem, organizationId, orderIds, "-created_date", 10000),
        related(entities.OrderPayment, organizationId, orderIds, "-created_date", 10000),
        related(entities.OrderStatusHistory, organizationId, orderIds, "-event_at", 5000),
        related(entities.OrderStateSnapshot, organizationId, orderIds, "-last_source_event_at", 5000),
      ]);
    } else if (section === "finance") {
      [result.payments, result.history, result.payables] = await Promise.all([
        related(entities.OrderPayment, organizationId, orderIds, "-created_date", 10000),
        related(entities.OrderStatusHistory, organizationId, orderIds, "-event_at", 5000),
        entities.Payable.filter({ organization_id: organizationId }, "-due_date", 2000).catch(() => []),
      ]);
    } else if (section === "goals") {
      [result.payables, result.goals] = await Promise.all([
        entities.Payable.filter({ organization_id: organizationId }, "-due_date", 2000).catch(() => []),
        entities.OperationGoal.filter({ organization_id: organizationId }, "-month", 24).catch(() => []),
      ]);
    }

    result.stores = await storesPromise;
    return json({ ok: true, organization_id: organizationId, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "DELIVERY_DATA_FAILED";
    const status = message === "AUTH_REQUIRED" ? 401 : message === "TENANT_NOT_FOUND" ? 404 : message === "ORGANIZATION_REQUIRED" || message === "TENANT_NOT_CONFIGURED" ? 400 : 500;
    console.error("get_delivery_section_data_error", { message, section });
    return json({ ok: false, error: message }, status);
  }
}

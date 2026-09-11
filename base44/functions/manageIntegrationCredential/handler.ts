import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

const clean = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
const integer = (value: unknown) => Math.trunc(Number(value || 0));
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map((byte) => byte.toString(16).padStart(2, "0")).join("");

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function handleRequest(req: Request) {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);
  if (user.role !== "admin") return json({ error: "FORBIDDEN", message: "Somente administradores podem gerenciar credenciais." }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }
  const action = clean(body?.action, 40);
  const organizationId = clean(body?.organization_id, 120);
  const storeId = integer(body?.store_id);
  if (!organizationId || !storeId) return json({ error: "INVALID_SCOPE", message: "Empresa e loja são obrigatórias." }, 400);

  const entities = base44.asServiceRole.entities;
  const tenants = await entities.Tenant.filter({ organization_id: organizationId, store_id: storeId, active: true }, "-updated_date", 2).catch(() => []);
  if (!Array.isArray(tenants) || !tenants.length) return json({ error: "TENANT_NOT_FOUND", message: "Empresa/loja ativa não encontrada." }, 404);

  const rows = await entities.IntegrationCredential.filter({ organization_id: organizationId, store_id: storeId }, "-updated_date", 10).catch(() => []);
  const current = Array.isArray(rows) ? rows.find((row: any) => row.active !== false) || rows[0] : null;
  const now = new Date().toISOString();

  if (action === "provision") {
    if (current?.id && current.active !== false) return json({ ok: true, status: "already_provisioned" });
    const created = await entities.IntegrationCredential.create({ organization_id: organizationId, store_id: storeId, label: clean(tenants[0]?.name || organizationId, 180), webhook_key: randomKey(), mcp_token: randomKey(), active: true, last_rotated_at: now });
    return json({ ok: true, status: "provisioned", id: created?.id || null });
  }

  if (action === "rotate") {
    if (current?.id) {
      await entities.IntegrationCredential.update(String(current.id), { webhook_key: randomKey(), mcp_token: randomKey(), active: true, last_rotated_at: now });
      return json({ ok: true, status: "rotated" });
    }
    const created = await entities.IntegrationCredential.create({ organization_id: organizationId, store_id: storeId, label: clean(tenants[0]?.name || organizationId, 180), webhook_key: randomKey(), mcp_token: randomKey(), active: true, last_rotated_at: now });
    return json({ ok: true, status: "provisioned", id: created?.id || null });
  }

  if (action === "revoke") {
    if (!current?.id) return json({ ok: true, status: "already_revoked" });
    await entities.IntegrationCredential.update(String(current.id), { active: false, last_rotated_at: now });
    return json({ ok: true, status: "revoked" });
  }

  return json({ error: "INVALID_ACTION" }, 400);
}
import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

const clean = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
const integer = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
};

export async function handleRequest(req: Request) {
  if (req.method !== "POST") {
    return Response.json({ ok: false, error: "METHOD_NOT_ALLOWED" }, { status: 405, headers: { Allow: "POST" } });
  }

  const base44 = createClientFromRequest(req);

  try {
    const currentUser = await base44.auth.me();
    if (!currentUser?.id) {
      return Response.json({ ok: false, error: "AUTH_REQUIRED" }, { status: 401 });
    }

    const organizationId = clean(Deno.env.get("ORGANIZATION_ID"), 120);
    const storeId = integer(Deno.env.get("INSTADELIVERY_STORE_ID"));
    if (!organizationId || !storeId) {
      return Response.json({ ok: false, error: "DELIVERY_SCOPE_NOT_CONFIGURED" }, { status: 503 });
    }

    if (currentUser.organization_id === organizationId && Number(currentUser.store_id) === storeId) {
      return Response.json({
        ok: true,
        changed: false,
        organization_id: organizationId,
        store_id: storeId,
      });
    }

    const updatedUser = await base44.asServiceRole.entities.User.update(String(currentUser.id), {
      organization_id: organizationId,
      store_id: storeId,
    });

    return Response.json({
      ok: true,
      changed: true,
      organization_id: updatedUser?.organization_id || organizationId,
      store_id: Number(updatedUser?.store_id || storeId),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("ensure_delivery_access_error", { message });
    return Response.json({ ok: false, error: "DELIVERY_ACCESS_FAILED" }, { status: 500 });
  }
}

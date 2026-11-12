import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { priceCart, OrderValidationError, toCents } from './pricing.mjs';
import { checkCategories, isComplementAvailable } from './catalogRules.mjs';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const raw = await req.text();
    if (!raw || raw.length > 100000) return Response.json({ error: "Pedido vazio ou muito grande." }, { status: 413 });
    let body;
    try { body = JSON.parse(raw); } catch { return Response.json({ error: "Dados do pedido inválidos." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Formato de pedido inválido." }, { status: 400 });
    const clean = (value, max) => String(value ?? "").trim().slice(0, max);
    const slug = clean(body.slug, 100).toLowerCase();
    const customerName = clean(body.customer_name, 180);
    const customerPhone = String(body.customer_phone || "").replace(/\D/g, "");
    const fulfillmentType = body.fulfillment_type === "pickup" ? "pickup" : "delivery";
    const items = Array.isArray(body.items) ? body.items : [];
    const paymentMethod = clean(body.payment_method, 60);
    const notes = clean(body.notes, 2000);
    const requestId = String(body.client_request_id || "").trim();
    if (requestId && !/^[a-z0-9-]{16,100}$/i.test(requestId)) return Response.json({ error: "Identificador de tentativa inválido." }, { status: 400 });
    if (!/^[a-z0-9-]{1,100}$/.test(slug)) return Response.json({ error: "Identificador da loja inválido." }, { status: 400 });
    if (items.length > 40) return Response.json({ error: "Limite de itens excedido." }, { status: 400 });
    if (customerName.length > 180 || customerPhone.length > 15) return Response.json({ error: "Dados de contato inválidos." }, { status: 400 });

    if (!slug) return Response.json({ error: "Identificador da loja ausente." }, { status: 400 });
    if (!customerName || customerName.length < 2) return Response.json({ error: "Informe seu nome completo." }, { status: 400 });
    if (customerPhone.length < 10) return Response.json({ error: "Telefone inválido. Informe o DDD e o número." }, { status: 400 });
    if (!items.length) return Response.json({ error: "Seu carrinho está vazio." }, { status: 400 });
    if (fulfillmentType === "delivery" && (!body.address_street || !body.address_district)) {
      return Response.json({ error: "Endereço de entrega incompleto." }, { status: 400 });
    }

    // Load store profile by slug
    const storeResult = await base44.asServiceRole.entities.StoreProfile.filter({ slug }, { limit: 1 });
    const store = storeResult.items?.[0];
    if (!store) return Response.json({ error: "Loja não encontrada." }, { status: 404 });
    let requestFingerprint = "";
    if (requestId) {
      const signature = JSON.stringify({ slug, customerName, customerPhone, fulfillmentType, items, paymentMethod, notes, address_street: clean(body.address_street, 250), address_number: clean(body.address_number, 50), address_district: clean(body.address_district, 150), address_city: clean(body.address_city, 150), address_postal_code: clean(body.address_postal_code, 20), address_reference: clean(body.address_reference, 250) });
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signature));
      requestFingerprint = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const existingResult = await base44.asServiceRole.entities.NativeOrder.filter({ organization_id: store.organization_id, store_slug: store.slug, client_request_id: requestId }, { limit: 2 });
      const existing = existingResult.items?.[0];
      if (existing) {
        if (existing.request_fingerprint !== requestFingerprint) return Response.json({ error: "Esta tentativa já foi usada para outro pedido. Reinicie a finalização." }, { status: 409 });
        return Response.json({ ok: true, duplicate: true, order_id: existing.id, order_number: String(existing.id).slice(-6).toUpperCase(), total: existing.total, estimated_delivery_time: store.estimated_delivery_time || null });
      }
    }
    if (store.is_open === false) return Response.json({ error: "A loja está fechada no momento." }, { status: 400 });

    const fulfillmentOk = fulfillmentType === "delivery"
      ? store.accept_delivery !== false
      : store.accept_pickup !== false;
    if (!fulfillmentOk) return Response.json({ error: "Modalidade indisponível para esta loja." }, { status: 400 });

    const minOrder = Number(store.min_order_value || 0);

    // Load and validate products
    const productIds = [...new Set(items.map((i) => String(i?.product_id || "")).filter(Boolean))];
    if (!productIds.length) return Response.json({ error: "Selecione ao menos um produto." }, { status: 400 });

    const [productResult, groupResult, categoryResult] = await Promise.all([
      base44.asServiceRole.entities.Product.filter({ id: { $in: productIds }, organization_id: store.organization_id }, { limit: 200 }),
      base44.asServiceRole.entities.ComplementGroup.filter({ organization_id: store.organization_id, active: true }, { limit: 200 }),
      base44.asServiceRole.entities.ProductCategory.filter({ organization_id: store.organization_id }, { limit: 300 })
    ]);
    if (!checkCategories(productResult.items||[],categoryResult.items||[])) return Response.json({error:"Há produtos de um grupo pausado ou indisponível."},{status:409});
    const priced = priceCart(items, productResult.items || [], (groupResult.items || []).filter(isComplementAvailable));
    const subtotal = priced.subtotal;
    const orderItems = priced.items;

    if (minOrder > 0 && subtotal < minOrder) {
      return Response.json({ error: `Pedido mínimo de R$ ${minOrder.toFixed(2).replace(".", ",")} não atingido.` }, { status: 400 });
    }

    const deliveryFee = fulfillmentType === "delivery" ? toCents(store.delivery_fee_default || 0, "Taxa de entrega") / 100 : 0;
    const total = Math.round((subtotal + deliveryFee) * 100) / 100;

    const order = await base44.asServiceRole.entities.NativeOrder.create({
      organization_id: store.organization_id,
      store_slug: store.slug,
      customer_name: customerName,
      customer_phone: customerPhone,
      fulfillment_type: fulfillmentType,
      address_street: clean(body.address_street, 250),
      address_number: clean(body.address_number, 50),
      address_district: clean(body.address_district, 150),
      address_city: clean(body.address_city, 150),
      address_postal_code: clean(body.address_postal_code, 20),
      address_reference: clean(body.address_reference, 250),
      items: orderItems,
      subtotal,
      delivery_fee: deliveryFee,
      total,
      payment_method: paymentMethod || "pending",
      client_request_id: requestId || undefined,
      request_fingerprint: requestFingerprint || undefined,
      status: "received",
      notes,
      source: "native",
      confirmed_at: new Date().toISOString(),
    });

    return Response.json({
      ok: true,
      order_id: order.id,
      order_number: String(order.id).slice(-6).toUpperCase(),
      total,
      estimated_delivery_time: store.estimated_delivery_time || null,
    });
  } catch (error) {
    if (error instanceof OrderValidationError) return Response.json({ error: error.message }, { status: error.status });
    console.error("createNativeOrder_failed", error);
    return Response.json({ error: "Não foi possível registrar o pedido. Tente novamente." }, { status: 500 });
  }
}
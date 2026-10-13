import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const slug = String(body.slug || "").trim().toLowerCase();
    const customerName = String(body.customer_name || "").trim();
    const customerPhone = String(body.customer_phone || "").replace(/\D/g, "");
    const fulfillmentType = body.fulfillment_type === "pickup" ? "pickup" : "delivery";
    const items = Array.isArray(body.items) ? body.items : [];
    const paymentMethod = String(body.payment_method || "").trim();
    const notes = String(body.notes || "").trim();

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
    if (store.is_open === false) return Response.json({ error: "A loja está fechada no momento." }, { status: 400 });

    const fulfillmentOk = fulfillmentType === "delivery"
      ? store.accept_delivery !== false
      : store.accept_pickup !== false;
    if (!fulfillmentOk) return Response.json({ error: "Modalidade indisponível para esta loja." }, { status: 400 });

    const minOrder = Number(store.min_order_value || 0);

    // Load and validate products
    const productIds = items.map((i) => String(i.product_id)).filter(Boolean);
    if (!productIds.length) return Response.json({ error: "Selecione ao menos um produto." }, { status: 400 });

    const productResult = await base44.asServiceRole.entities.Product.filter(
      { id: { $in: productIds }, organization_id: store.organization_id },
      { limit: 200 }
    );
    const products = productResult.items || [];
    const productMap = new Map(products.map((p) => [String(p.id), p]));

    let subtotal = 0;
    const orderItems = [];
    for (const entry of items) {
      const product = productMap.get(String(entry.product_id));
      if (!product) return Response.json({ error: "Produto não encontrado." }, { status: 400 });
      if (product.active === false || product.available === false) {
        return Response.json({ error: `Produto indisponível: ${product.name}` }, { status: 400 });
      }
      const quantity = Math.max(1, Math.floor(Number(entry.quantity) || 1));
      const unitPrice = Number(product.price || 0);
      const lineTotal = unitPrice * quantity;
      subtotal += lineTotal;
      orderItems.push({
        product_id: String(product.id),
        name: product.name,
        unit_price: unitPrice,
        quantity,
        total: lineTotal,
      });
    }

    if (minOrder > 0 && subtotal < minOrder) {
      return Response.json({ error: `Pedido mínimo de R$ ${minOrder.toFixed(2).replace(".", ",")} não atingido.` }, { status: 400 });
    }

    const deliveryFee = fulfillmentType === "delivery" ? Number(store.delivery_fee_default || 0) : 0;
    const total = subtotal + deliveryFee;

    const order = await base44.asServiceRole.entities.NativeOrder.create({
      organization_id: store.organization_id,
      store_slug: store.slug,
      customer_name: customerName,
      customer_phone: customerPhone,
      fulfillment_type: fulfillmentType,
      address_street: body.address_street || "",
      address_number: body.address_number || "",
      address_district: body.address_district || "",
      address_city: body.address_city || "",
      address_postal_code: body.address_postal_code || "",
      address_reference: body.address_reference || "",
      items: orderItems,
      subtotal,
      delivery_fee: deliveryFee,
      total,
      payment_method: paymentMethod || "pending",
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
    return Response.json({ error: error.message }, { status: 500 });
  }
}
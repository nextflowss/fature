import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const slug = String(body.slug || "").trim().toLowerCase();

    if (!slug) return Response.json({ error: "Slug obrigatório" }, { status: 400 });

    // Public lookup: find store profile by slug (no auth required)
    const profiles = await base44.asServiceRole.entities.StoreProfile.filter(
      { slug: slug },
      { limit: 1 }
    );
    const profile = profiles.items?.[0];
    if (!profile) return Response.json({ error: "Loja não encontrada" }, { status: 404 });

    const orgId = profile.organization_id;

    // Load categories and products in parallel
    const [categoriesResult, productsResult] = await Promise.all([
      base44.asServiceRole.entities.ProductCategory.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 200, fields: ["name", "sort_order", "description"] }
      ),
      base44.asServiceRole.entities.Product.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 500, fields: ["name", "description", "price", "image_url", "category_id", "available", "featured", "sort_order", "variations", "additionals"] }
      ),
    ]);

    return Response.json({
      store: {
        display_name: profile.display_name,
        logo_url: profile.logo_url,
        banner_url: profile.banner_url,
        primary_color: profile.primary_color,
        accent_color: profile.accent_color,
        phone: profile.phone,
        address_street: profile.address_street,
        address_number: profile.address_number,
        address_district: profile.address_district,
        address_city: profile.address_city,
        whatsapp_number: profile.whatsapp_number,
        is_open: profile.is_open,
        accept_delivery: profile.accept_delivery,
        accept_pickup: profile.accept_pickup,
        min_order_value: profile.min_order_value,
        delivery_fee_default: profile.delivery_fee_default,
        estimated_delivery_time: profile.estimated_delivery_time,
        payment_methods: profile.payment_methods,
      },
      categories: categoriesResult.items || [],
      products: productsResult.items || [],
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
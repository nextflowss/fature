import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { isCategoryOpen, isPaused, isOptionAvailable, isComplementAvailable } from './catalogRules.mjs';
import { effectiveChannels, validPublicSlug } from './availabilityRules.mjs';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const slug = String(body.slug || "").trim().toLowerCase();

    if (!validPublicSlug(slug)) return Response.json({ error: "Identificador da loja inválido" }, { status: 400 });

    // Public lookup: find store profile by slug (no auth required)
    const publicProfiles=await base44.asServiceRole.entities.StoreProfile.filter(
      {public_slug:slug},{limit:2}
    );
    if ((publicProfiles.items||[]).length>1)return Response.json({error:"Link público duplicado."},{status:409});
    const profiles = (publicProfiles.items||[]).length ? publicProfiles :
      await base44.asServiceRole.entities.StoreProfile.filter({slug},{limit:2});
    if ((profiles.items||[]).length>1) return Response.json({error:"Identificador de loja duplicado."},{status:409});
    let profile = profiles.items?.[0];
    if (!profile) {
      const old=await base44.asServiceRole.entities.StoreProfile.filter(
        { legacy_slugs: { $in: [slug] } }, {limit:2}
      );
      if ((old.items||[]).length>1) return Response.json({error:"Link antigo ambíguo."},{status:409});
      profile=old.items?.[0];
    }
    if (!profile) return Response.json({ error: "Loja não encontrada" }, { status: 404 });
    const orgId = profile.organization_id;
    const channels=effectiveChannels(profile);

    // The public menu only reads data from the resolved store organization.
    const [categoriesResult, productsResult, groupsResult] = await Promise.all([
      base44.asServiceRole.entities.ProductCategory.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 200, fields: ["id", "name", "sort_order", "description", "paused_until", "active"] }
      ),
      base44.asServiceRole.entities.Product.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 500, fields: ["id", "name", "description", "price", "image_url", "category_id", "available", "featured", "sort_order", "variations", "additionals", "stock_enabled", "stock_quantity", "paused_until"] }
      ),
      base44.asServiceRole.entities.ComplementGroup.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 200 }
      ),
    ]);

    return Response.json({
      store: {
        slug: profile.public_slug||profile.slug,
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
        is_open: channels.any,
        accept_delivery: channels.delivery,
        accept_pickup: channels.pickup,
        accept_dine_in: channels.table,
        closure_mode: channels.mode,
        scheduled_closure_at: channels.scheduledAt,
        closure_reason: channels.reason,
        min_order_value: profile.min_order_value,
        delivery_fee_default: profile.delivery_fee_default,
        estimated_delivery_time: profile.estimated_delivery_time,
        payment_methods: profile.payment_methods,
      },
      categories: (categoriesResult.items || []).filter(isCategoryOpen),
      products: (productsResult.items || []).filter(p=>!p.category_id||(categoriesResult.items||[]).some(c=>c.id===p.category_id&&isCategoryOpen(c))).map((p) => ({
        id: p.id, name: p.name, description: p.description, price: p.price,
        category_id: p.category_id, image_url: p.image_url, featured: p.featured,
        sort_order: p.sort_order, available: p.available !== false && !isPaused(p) && (p.stock_enabled !== true || Number(p.stock_quantity || 0) > 0),
      })),
      complement_groups: (groupsResult.items || []).filter(isComplementAvailable).map((g) => ({
        id: g.id, name: g.name, description: g.description || "",
        min_select: g.min_select ?? 0, max_select: g.max_select ?? 1,
        sort_order: g.sort_order || 0, product_ids: g.product_ids || [],
        options: (Array.isArray(g.options) ? g.options : []).filter(isOptionAvailable).map((o) => ({ id: o.id, name: o.name, price: o.price, sort_order: o.sort_order || 0 })),
      })),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}
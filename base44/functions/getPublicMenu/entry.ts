import {hasActivePublicTenant} from "./publicTenantGuard.mjs";
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { isCategoryOpen, isPaused, isOptionAvailable, isComplementAvailable } from './catalogRules.mjs';
import { effectiveChannels, validPublicSlug } from './availabilityRules.mjs';

import {publicCategory} from "./publicCategory.mjs";

export default async function(req: Request): Promise<Response> {
  if(req.method!=="POST")return Response.json({error:"Método não permitido."},{status:405,headers:{Allow:"POST"}});
  try {
    const base44 = createClientFromRequest(req);
    const raw=await req.text();
    if(!raw||raw.length>2000)return Response.json({error:"Solicitação inválida."},{status:400});
    let body;
    try{body=JSON.parse(raw);}catch{return Response.json({error:"Solicitação inválida."},{status:400});}
    if(!body||typeof body!=="object"||Array.isArray(body))return Response.json({error:"Solicitação inválida."},{status:400});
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
    if(!await hasActivePublicTenant(base44.asServiceRole.entities,orgId))return Response.json({error:"Loja indisponível."},{status:404});
    const channels=effectiveChannels(profile);
    const type=["food","retail","services"].includes(profile.business_vertical)?profile.business_vertical:"food";
    const serviceMode=type==="services";
    const zoneMode=profile.delivery_fee_mode==="zone";

    // The public menu only reads data from the resolved store organization.
    const [categoriesResult, productsResult, groupsResult, zonesResult] = await Promise.all([
      base44.asServiceRole.entities.ProductCategory.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 200, fields: ["id", "name", "sort_order", "description", "paused_until", "active"] }
      ),
      base44.asServiceRole.entities.Product.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 500, fields: ["id", "name", "description", "price", "image_url", "category_id", "available", "featured", "sort_order", "variations", "additionals", "stock_enabled", "stock_quantity", "paused_until", "item_kind", "service_duration_minutes"] }
      ),
      base44.asServiceRole.entities.ComplementGroup.filter(
        { organization_id: orgId, active: true },
        { sort: "sort_order", limit: 200 }
      ),
      base44.asServiceRole.entities.DeliveryZone.filter(
        { organization_id: orgId }, {sort:"sort_order",limit:300}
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
        header_background_color: profile.header_background_color,
        header_text_color: profile.header_text_color,
        logo_background_mode: profile.logo_background_mode,
        logo_background_color: profile.logo_background_color,
        category_background_color: profile.category_background_color,
        category_text_color: profile.category_text_color,
        welcome_message: profile.welcome_message,
        welcome_background_color: profile.welcome_background_color,
        welcome_text_color: profile.welcome_text_color,
        page_background_color: profile.page_background_color,
        page_background_url: profile.page_background_url,
        menu_layout: profile.menu_layout,
        phone: profile.phone,
        address_street: profile.address_street,
        address_number: profile.address_number,
        address_district: profile.address_district,
        address_city: profile.address_city,
        whatsapp_number: profile.whatsapp_number,
        is_open:serviceMode?profile.is_open!==false&&profile.online_closure_mode!=="all":channels.any,
        business_vertical:type,
        service_booking_enabled:serviceMode&&profile.service_booking_enabled===true,
        schedule_enabled:profile.enforce_opening_hours===true,
        outside_hours:channels.outsideHours,
        accept_delivery: !serviceMode&&channels.delivery && (!zoneMode || (zonesResult.items||[]).some(z=>z.active!==false)),
        accept_pickup: !serviceMode&&channels.pickup,
        accept_dine_in: type==="food"&&channels.table,
        closure_mode: channels.mode,
        scheduled_closure_at: channels.scheduledAt,
        closure_reason: channels.reason,
        min_order_value: profile.min_order_value,
        delivery_fee_default: profile.delivery_fee_default,
        estimated_delivery_time: profile.estimated_delivery_time,
        payment_methods: profile.payment_methods,
        show_whatsapp_button: profile.show_whatsapp_button ?? true,
        show_order_notes: profile.show_order_notes ?? true,
        show_delivery_fee_on_menu: profile.show_delivery_fee_on_menu ?? true,
        require_delivery_minimum: profile.require_delivery_minimum ?? true,
        auto_accept_online_orders: profile.auto_accept_online_orders ?? false,
        show_whatsapp_after_order: profile.show_whatsapp_after_order ?? true,
        require_table_phone: profile.require_table_phone ?? false,
        delivery_fee_mode: zoneMode?"zone":"fixed",
        delivery_zones_configured: zoneMode,
        delivery_zones: (zoneMode?(zonesResult.items||[]):[]).filter(z=>z.active!==false).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.name).localeCompare(String(b.name),"pt-BR")).map(z=>({id:z.id,name:z.name,city:z.city||"",fee:Number(z.fee||0),estimated_minutes:Number(z.estimated_minutes||30)})),
      },
      categories: (categoriesResult.items || []).filter(isCategoryOpen).map(publicCategory),
      products: (productsResult.items || []).filter(p=>(serviceMode?p.item_kind==="service":p.item_kind!=="service")&&(!p.category_id||(categoriesResult.items||[]).some(c=>c.id===p.category_id&&isCategoryOpen(c)))).map((p) => ({
        id: p.id, name: p.name, description: p.description, price: p.price,
        item_kind:p.item_kind||"product",service_duration_minutes:Number(p.service_duration_minutes||30),
        category_id: p.category_id, image_url: p.image_url, featured: p.featured,
        sort_order: p.sort_order, available: p.available !== false && !isPaused(p) && (p.stock_enabled !== true || Number(p.stock_quantity || 0) > 0),
      })),
      complement_groups: (groupsResult.items || []).filter(isComplementAvailable)
        .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.name||"").localeCompare(String(b.name||""),"pt-BR")).map((g) => ({
        id: g.id, name: g.name, description: g.description || "",
        min_select: g.min_select ?? 0, max_select: g.max_select ?? 1,
        sort_order: g.sort_order || 0, product_ids: g.product_ids || [],
        options: (Array.isArray(g.options) ? g.options : []).filter(isOptionAvailable)
          .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.name||"").localeCompare(String(b.name||""),"pt-BR"))
          .map((o) => ({ id: o.id, name: o.name, price: o.price, sort_order: o.sort_order || 0 })),
      })),
    });
  } catch {
    return Response.json({ error: "Não foi possível carregar o catálogo." }, { status: 503 });
  }
}
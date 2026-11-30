import {hasActivePublicTenant} from "./publicTenantGuard.mjs";
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { priceCart, OrderValidationError, toCents } from './pricing.mjs';
import { checkCategories, isComplementAvailable } from './catalogRules.mjs';
import { effectiveChannels, validPublicSlug } from './availabilityRules.mjs';
import { reserveDailyTicket } from './dailyTicket.mjs';

export default async function(req: Request): Promise<Response> {
  if(req.method!=="POST")return Response.json({error:"Método não permitido."},{status:405,headers:{Allow:"POST"}});
  try {
    const base44 = createClientFromRequest(req);
    const raw = await req.text();
    if (!raw || raw.length > 100000) return Response.json({ error: "Pedido vazio ou muito grande." }, { status: 413 });
    let body;
    try { body = JSON.parse(raw); } catch { return Response.json({ error: "Dados do pedido inválidos." }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Formato de pedido inválido." }, { status: 400 });
    const clean = (value, max) => String(value ?? "").trim().slice(0, max);
    const slug = clean(body.slug, 100).toLowerCase();
    const tableLabel=clean(body.table_label,60);
    const fulfillmentType = String(body.fulfillment_type || "delivery");
    const customerName = clean(body.customer_name, 180) || (fulfillmentType==="table" ? "Cliente da "+tableLabel : "");
    const customerPhone = String(body.customer_phone || "").replace(/\D/g, "");
    let items = Array.isArray(body.items) ? body.items : [];
    const paymentMethod = clean(body.payment_method, 60);
    let notes = clean(body.notes, 2000);
    const deliveryZoneId = clean(body.delivery_zone_id,120);
    const requestId = String(body.client_request_id || "").trim();
    if (requestId && !/^[a-z0-9-]{16,100}$/i.test(requestId)) return Response.json({ error: "Identificador de tentativa inválido." }, { status: 400 });
    if (!validPublicSlug(slug)) return Response.json({ error: "Identificador da loja inválido." }, { status: 400 });
    if (!["delivery","pickup","table"].includes(fulfillmentType)) return Response.json({error:"Tipo de pedido inválido."},{status:400});
    if (fulfillmentType==="table" && (!/^([a-zA-ZÀ-ÿ0-9 -]{1,60})$/.test(tableLabel) || !/[0-9]/.test(tableLabel)))
      return Response.json({error:"Informe um número de mesa válido."},{status:400});
    if (items.length > 40) return Response.json({ error: "Limite de itens excedido." }, { status: 400 });
    if (customerName.length > 180 || customerPhone.length > 15) return Response.json({ error: "Dados de contato inválidos." }, { status: 400 });

    if (!slug) return Response.json({ error: "Identificador da loja ausente." }, { status: 400 });
    if (!customerName || customerName.length < 2) return Response.json({ error: "Informe seu nome completo." }, { status: 400 });
    if(fulfillmentType!=="table" && customerPhone.length < 10) return Response.json({ error: "Telefone inválido. Informe o DDD e o número." }, { status: 400 });
    if(fulfillmentType==="table" && customerPhone.length>0 && customerPhone.length<10) return Response.json({error:"Telefone opcional inválido. Informe o DDD ou deixe em branco."},{status:400});
    if (!items.length) return Response.json({ error: "Seu carrinho está vazio." }, { status: 400 });
    if (fulfillmentType === "delivery" && (!clean(body.address_street,250) || !clean(body.address_district,150) || !clean(body.address_number,50))) {
      return Response.json({ error: "Endereço de entrega incompleto." }, { status: 400 });
    }

    // Load store profile by slug
    const publicResult=await base44.asServiceRole.entities.StoreProfile.filter({public_slug:slug},{limit:2});
    if((publicResult.items||[]).length>1)return Response.json({error:"Link público duplicado."},{status:409});
    const storeResult=(publicResult.items||[]).length ? publicResult :
      await base44.asServiceRole.entities.StoreProfile.filter({slug},{limit:2});
    if ((storeResult.items||[]).length>1)return Response.json({error:"Identificador de loja duplicado."},{status:409});
    let store = storeResult.items?.[0];
    if (!store) {
      const aliases=await base44.asServiceRole.entities.StoreProfile.filter({legacy_slugs:{$in:[slug]}},{limit:2});
      if((aliases.items||[]).length>1)return Response.json({error:"Link antigo ambíguo."},{status:409});
      store=aliases.items?.[0];
    }
    if (!store) return Response.json({ error: "Loja não encontrada." }, { status: 404 });
    if(!await hasActivePublicTenant(base44.asServiceRole.entities,store.organization_id))return Response.json({error:"Loja indisponível."},{status:404});
    if(store.business_vertical==="services")return Response.json({error:"Serviços devem ser solicitados pela agenda da empresa.",status:"service_only"},{status:409});
    if(store.business_vertical==="retail"&&fulfillmentType==="table")return Response.json({error:"Pedido por mesa não está habilitado para este tipo de negócio."},{status:409});
    if(fulfillmentType!=="table"&&(!paymentMethod||!Array.isArray(store.payment_methods)||!store.payment_methods.includes(paymentMethod)))
      return Response.json({error:"Escolha uma forma de pagamento habilitada pela empresa."},{status:409});
    if(store.require_table_phone===true&&fulfillmentType==="table"&&customerPhone.length<10)
      return Response.json({error:"Informe seu telefone para o pedido da mesa."},{status:400});
    if(store.show_order_notes===false){
      notes="";
      items=items.map(row=>row&&typeof row==="object"?{...row,notes:""}:row);
    }
    let requestFingerprint = "";
    if (requestId) {
      const signature = JSON.stringify({ slug, customerName, customerPhone, fulfillmentType, ...(fulfillmentType==="table"?{tableLabel}:{}), items, paymentMethod, notes, ...(deliveryZoneId?{deliveryZoneId}:{}), address_street: clean(body.address_street, 250), address_number: clean(body.address_number, 50), address_district: clean(body.address_district, 150), address_city: clean(body.address_city, 150), address_postal_code: clean(body.address_postal_code, 20), address_reference: clean(body.address_reference, 250) });
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signature));
      requestFingerprint = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const existingResult = await base44.asServiceRole.entities.NativeOrder.filter({ organization_id: store.organization_id, client_request_id: requestId }, { limit: 2 });
      const existing = existingResult.items?.[0];
      if (existing) {
        if (existing.request_fingerprint !== requestFingerprint) return Response.json({ error: "Esta tentativa já foi usada para outro pedido. Reinicie a finalização." }, { status: 409 });
        return Response.json({ ok: true, duplicate: true, order_id: existing.id, order_number: String(existing.id).slice(-6).toUpperCase(), status: existing.status, total: existing.total, ticket_number: existing.ticket_number || null, estimated_delivery_time: store.estimated_delivery_time || null });
      }
    }
    const open=effectiveChannels(store);
    if(!open[fulfillmentType]) return Response.json({ error: "Este canal está fechado para novos pedidos no momento.", channel:fulfillmentType }, { status: 409 });

    const minOrder = Number(store.min_order_value || 0);

    // Load and validate products
    const productIds = [...new Set(items.map((i) => String(i?.product_id || "")).filter(Boolean))];
    if (!productIds.length) return Response.json({ error: "Selecione ao menos um produto." }, { status: 400 });

    const [productResult, groupResult, categoryResult] = await Promise.all([
      base44.asServiceRole.entities.Product.filter({ id: { $in: productIds }, organization_id: store.organization_id }, { limit: 200 }),
      base44.asServiceRole.entities.ComplementGroup.filter({ organization_id: store.organization_id, active: true }, { limit: 200 }),
      base44.asServiceRole.entities.ProductCategory.filter({ organization_id: store.organization_id }, { limit: 300 })
    ]);
    if ((productResult.items||[]).some(p=>p.item_kind==="service"))return Response.json({error:"Serviços não podem ser adicionados ao carrinho de produtos."},{status:409});
    if (!checkCategories(productResult.items||[],categoryResult.items||[])) return Response.json({error:"Há produtos de um grupo pausado ou indisponível."},{status:409});
    const priced = priceCart(items, productResult.items || [], (groupResult.items || []).filter(isComplementAvailable));
    const subtotal = priced.subtotal;
    const orderItems = priced.items;

    // Only delivery uses a minimum order threshold; QR table orders may be small.
    if (fulfillmentType === "delivery" && store.require_delivery_minimum!==false && minOrder > 0 && subtotal < minOrder) {
      return Response.json({ error: `Pedido mínimo de R$ ${minOrder.toFixed(2).replace(".", ",")} não atingido.` }, { status: 400 });
    }

    const zoneMode=store.delivery_fee_mode==="zone";
    let zone = null;
    if(fulfillmentType==="delivery"&&zoneMode){
      const zoneResult=await base44.asServiceRole.entities.DeliveryZone.filter({organization_id:store.organization_id},{limit:300});
      const configured=zoneResult.items||[];
      if(!configured.length)return Response.json({error:"Ainda não existem bairros cadastrados para entrega. Entre em contato com a loja."},{status:409});
      zone=configured.find(item=>item.id===deliveryZoneId&&item.active!==false)||null;
      if(!zone)return Response.json({error:"Bairro não atendido. Selecione uma região disponível."},{status:409});
    }
    if(fulfillmentType==="delivery"&&!zoneMode&&(store.delivery_fee_default===null||store.delivery_fee_default===undefined||store.delivery_fee_default===""))
      return Response.json({error:"A taxa de entrega ainda não foi configurada pela empresa."},{status:409});
    const deliveryFee=fulfillmentType==="delivery"
      ?toCents(zone?zone.fee:store.delivery_fee_default,"Taxa de entrega")/100:0;
    const total=Math.round((subtotal+deliveryFee)*100)/100;
    // The customer must approve the exact total before the WhatsApp agent
    // places the order. Reject stale quotes; never charge an unseen change.
    if(body.expected_total!==undefined&&body.expected_total!==null&&
       toCents(body.expected_total,"Total confirmado")!==Math.round(total*100))
      return Response.json({error:"O valor do pedido foi atualizado. Confira o resumo e confirme novamente."},{status:409});
    let cashChangeFor=0;
    if(fulfillmentType!=="table"&&paymentMethod==="Dinheiro"&&body.cash_change_for!=null&&body.cash_change_for!==""){
      cashChangeFor=toCents(body.cash_change_for,"Valor para troco")/100;
      if(cashChangeFor<total)return Response.json({error:"O valor informado para troco é menor que o pedido."},{status:400});
    }

    // Check availability again immediately before creating the order: a manager
    // may close the channel while the shopper is choosing their products.
    const latest=await base44.asServiceRole.entities.StoreProfile.filter({id:store.id,organization_id:store.organization_id},{limit:1});
    if (!latest.items?.[0] || !effectiveChannels(latest.items[0])[fulfillmentType])
      return Response.json({error:"O atendimento deste canal foi encerrado enquanto você finalizava. Seu pedido não foi enviado."},{status:409});
    if(fulfillmentType==="table"&&latest.items[0].require_table_phone===true&&customerPhone.length<10)
      return Response.json({error:"O telefone passou a ser obrigatório. Atualize os dados da mesa."},{status:409});
    if(fulfillmentType==="delivery"&&latest.items[0].require_delivery_minimum!==false&&subtotal<Number(latest.items[0].min_order_value||0))
      return Response.json({error:"O pedido mínimo foi alterado. Confira o valor antes de finalizar."},{status:409});
    if(fulfillmentType==="delivery"&&(latest.items[0].delivery_fee_mode==="zone")!==zoneMode)
      return Response.json({error:"O cálculo de entrega foi atualizado pela loja. Recarregue o pedido."},{status:409});
    if(fulfillmentType==="delivery" && zone){
      const checked=await base44.asServiceRole.entities.DeliveryZone.filter({id:zone.id,organization_id:store.organization_id,active:true},{limit:2});
      if(!checked.items?.[0]||checked.items[0].updated_date!==zone.updated_date)
        return Response.json({error:"A taxa ou disponibilidade do bairro foi alterada. Atualize o pedido."},{status:409});
    }

    // Reserve a unique display number per store/business day before saving.
    // Missing numbers on provider failure are safer than duplicate tickets.
    const ticket = await reserveDailyTicket(base44.asServiceRole.entities.StoreProfile,latest.items[0]);
    const order = await base44.asServiceRole.entities.NativeOrder.create({
      organization_id: store.organization_id,
      ticket_number: ticket.number,
      ticket_day: ticket.day,
      store_slug: store.public_slug||store.slug,
      customer_name: customerName,
      customer_phone: customerPhone,
      fulfillment_type: fulfillmentType,
      table_label: fulfillmentType==="table" ? tableLabel : "",
      address_street: fulfillmentType==="delivery" ? clean(body.address_street, 250) : "",
      address_number: fulfillmentType==="delivery" ? clean(body.address_number, 50) : "",
      address_district: fulfillmentType==="delivery" ? (zone?.name||clean(body.address_district, 150)) : "",
      delivery_zone_id: fulfillmentType==="delivery"?(zone?.id||""):"",
      address_city: fulfillmentType==="delivery" ? (zone?.city||clean(body.address_city, 150)) : "",
      address_postal_code: fulfillmentType==="delivery" ? clean(body.address_postal_code, 20) : "",
      address_reference: fulfillmentType==="delivery" ? clean(body.address_reference, 250) : "",
      items: orderItems,
      subtotal,
      delivery_fee: deliveryFee,
      total,
      payment_method: fulfillmentType==="table" ? "Pagar na mesa / no caixa" : (paymentMethod || "pending"),
      payment_status: "pending",
      cash_change_for:cashChangeFor||undefined,
      client_request_id: requestId || undefined,
      request_fingerprint: requestFingerprint || undefined,
      status: latest.items[0].auto_accept_online_orders===true?"preparing":"received",
      ...(latest.items[0].auto_accept_online_orders===true?{prep_started_at:new Date().toISOString()}:{}),
      notes,
      source: fulfillmentType==="table"?"native_table":"native",
      confirmed_at: new Date().toISOString(),
    });

    return Response.json({
      ok: true,
      order_id: order.id,
      order_number: String(order.id).slice(-6).toUpperCase(),
      ticket_number: order.ticket_number,
      status: order.status,
      total,
      estimated_delivery_time: store.estimated_delivery_time || null,
    });
  } catch (error) {
    if (error instanceof OrderValidationError) return Response.json({ error: error.message }, { status: error.status });
    console.error("createNativeOrder_failed");
    return Response.json({ error: "Não foi possível registrar o pedido. Tente novamente." }, { status: 500 });
  }
}
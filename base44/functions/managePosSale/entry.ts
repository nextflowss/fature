import { createClientFromRequest } from "npm:@base44/sdk@0.8.59";
import { priceCart, OrderValidationError } from "./pricing.mjs";
import { readCustomer, normalizePayments, readDiscount, decorateLines, assertSentItemsPreserved } from "./posRules.mjs";
import { couponCode, computeCoupon } from "./couponRules.mjs";
import { checkCategories, isComplementAvailable } from "./catalogRules.mjs";
import {requireTenantPermissions} from "./requireTenantPermissions.mjs";

const rows = value => Array.isArray(value) ? value : (Array.isArray(value?.items) ? value.items : []);
const safe = (v,max=200) => String(v??"").trim().slice(0,max);
const json = (data,status=200) => Response.json(data,{status});
const validRequestId = id => /^[a-f0-9-]{20,100}$/i.test(id);

export default async function(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({error:"Método não permitido."},405);
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(()=>null);
    if (!user) return json({error:"É necessário entrar na conta."},401);

    const text = await req.text();
    if (!text || text.length>120000) return json({error:"Solicitação inválida ou muito grande."},413);
    let body;
    try { body=JSON.parse(text); } catch {return json({error:"Dados inválidos."},400);}
    if (!body || typeof body!=="object" || Array.isArray(body)) return json({error:"Formato inválido."},400);
    const action = safe(body.action,30), org=safe(body.organization_id,120);
    const requestId=safe(body.client_request_id,110);
    if (!["open_table","save_table","save_order","finalize","close_table","validate_coupon","settle_order","cancel_order"].includes(action) || !org) return json({error:"Ação inválida."},400);
    if (["save_order","finalize","open_table"].includes(action) && !validRequestId(requestId)) return json({error:"Identificador da operação inválido."},400);
    const required=["can_operate_pos"];
    if(["finalize","close_table","settle_order"].includes(action))required.push("can_change_payment");
    if(action==="close_table")required.push("can_close_table");
    if(action==="cancel_order")required.push("can_cancel_orders");
    if(["save_table","validate_coupon"].includes(action))required.push("can_adjust_items");
    if(!(await requireTenantPermissions(base44,user,org,required)))return json({error:"Sua função não autoriza esta operação no PDV."},403);
    const client=base44.asServiceRole;
    const profileResult=await client.entities.StoreProfile.filter({organization_id:org},{limit:1});
    const profile=rows(profileResult)[0]||null;
    const now=new Date().toISOString();

    if (action==="validate_coupon") {
      const priced=await readAndPrice(client,org,body.items);
      const found=await lookupCoupon(client,org,body.coupon_code,priced.subtotal);
      return json({ok:true,code:found.code,discount:found.discount,subtotal:priced.subtotal});
    }

    if (action==="open_table") {
      const customer=readCustomer(body.customer||{},"table");
      const label=customer.table_label;
      const existing=rows(await client.entities.PosSale.filter({organization_id:org,sale_type:"table",table_status:"open"},{limit:150}));
      const retried=existing.find(row=>row.client_request_id===requestId);
      if (retried) {
        if (retried.table_label!==label) return json({error:"Esta tentativa já abriu outra mesa."},409);
        return json({ok:true,sale:retried,already_saved:true});
      }
      const match=existing.find(row=>String(row.table_label||"").toLocaleLowerCase("pt-BR")===label.toLocaleLowerCase("pt-BR"));
      if (match) return json({error:"Esta mesa já está aberta. Selecione-a no mapa.",sale_id:match.id},409);
      const sale=await client.entities.PosSale.create({
        organization_id:org,sale_type:"table",fulfillment_type:"table",table_label:label,table_status:"open",
        customer_name:customer.name||"",customer_phone:customer.phone,
        status:"open",items:[],subtotal:0,total:0,discount:0,
        payment_status:"pending",operator_email:safe(user.email,200),opened_at:now,
        kitchen_dispatch_pending:false,client_request_id:requestId,
      });
      return json({ok:true,sale,created:true});
    }

    const saleId=safe(body.sale_id,110);
    if (action==="settle_order"||action==="cancel_order") {
      if (!saleId) return json({error:"Pedido não informado."},400);
      const sale=rows(await client.entities.PosSale.filter({id:saleId,organization_id:org},{limit:1}))[0];
      if (!sale || sale.sale_type!=="counter") return json({error:"Pedido de balcão não localizado nesta empresa."},404);
      if (action==="settle_order" && sale.status==="completed" && sale.payment_status==="paid") return json({ok:true,already_saved:true,total:sale.total,sale_id:saleId});
      if (sale.status!=="open" || sale.payment_status==="paid") return json({error:"Este pedido já foi encerrado ou pago. Atualize a tela."},409);
      if (!sale.updated_date || body.expected_updated_date!==sale.updated_date) return json({error:"Pedido atualizado por outro operador. Recarregue antes de finalizar."},409);
      if (action==="cancel_order") {
        if ((sale.kitchen_batches||[]).length || sale.kitchen_dispatch_pending!==true) return json({error:"Este pedido já foi enviado ou processado. Confirme o cancelamento diretamente com a produção."},409);
        const reason=safe(body.reason,500);
        if (reason.length<3) return json({error:"Informe o motivo do cancelamento."},400);
        const updated=await client.entities.PosSale.updateMany(
          {id:saleId,organization_id:org,status:"open",payment_status:"pending",updated_date:sale.updated_date},
          {$set:{status:"cancelled",cancellation_reason:reason,cancelled_at:now,kitchen_dispatch_pending:false}}
        );
        if (updated.updated!==1) return json({error:"Este pedido mudou. Atualize e tente novamente."},409);
        return json({ok:true,cancelled:true,sale_id:saleId});
      }
      if (!Array.isArray(sale.items)||!sale.items.length) return json({error:"Pedido sem itens."},400);
      const payment=normalizePayments(safe(body.payment_method,40),body.payment_parts,Number(sale.total||0),body.cash_received,body.payment_confirmed);
      const updated=await client.entities.PosSale.updateMany(
        {id:saleId,organization_id:org,status:"open",payment_status:"pending",updated_date:sale.updated_date},
        {$set:{...payment,payment_status:"paid",status:"completed",paid_at:now,closed_at:now}}
      );
      if (updated.updated!==1) return json({error:"O pedido foi modificado por outra pessoa. Atualize."},409);
      return json({ok:true,sale_id:saleId,total:sale.total,paid:true});
    }

    if (action==="save_table"||action==="close_table") {
      if (!saleId) return json({error:"Mesa não informada."},400);
      const sale=rows(await client.entities.PosSale.filter({id:saleId,organization_id:org},{limit:1}))[0];
      if (!sale||sale.sale_type!=="table") return json({error:"Mesa não encontrada nesta empresa."},404);
      if (sale.table_status!=="open"||sale.status!=="open") return json({error:"Mesa já fechada ou cancelada. Atualize a tela."},409);
      if (!sale.updated_date || body.expected_updated_date!==sale.updated_date) return json({error:"Outro atendente alterou esta mesa. Recarregue antes de continuar."},409);
      if (action==="close_table") {
        if (!Array.isArray(sale.items)||sale.items.length===0) return json({error:"Mesa vazia."},400);
        const payment=normalizePayments(safe(body.payment_method,40),body.payment_parts,Number(sale.total||0),body.cash_received,body.payment_confirmed);
        const change={...payment,table_status:"closed",payment_status:"paid",status:"completed",closed_at:now,paid_at:now};
        const result=await client.entities.PosSale.updateMany(
          {id:saleId,organization_id:org,status:"open",table_status:"open",updated_date:sale.updated_date},
          {$set:change}
        );
        if (result.updated!==1) return json({error:"Outra pessoa fechou ou alterou esta mesa. Atualize."},409);
        return json({ok:true,sale_id:saleId,total:sale.total,closed:true});
      }
      if (!Array.isArray(body.items)||body.items.length===0) return json({error:"Inclua ao menos um item na comanda."},400);
      const products=await readAndPrice(client,org,body.items,sale.items);
      const coupon=body.coupon_code?await lookupCoupon(client,org,body.coupon_code,products.subtotal):null;
      const totals=readDiscount(products.subtotal,Number(body.discount||0)+Number(coupon?.discount||0),0,body.extra_fee||0);
      const pending=assertSentItemsPreserved(sale.kitchen_batches,products.items);
      const customer=readCustomer(body.customer||{},"table");
      if (customer.table_label!==sale.table_label) return json({error:"Trocar número da mesa durante atendimento não é permitido aqui."},409);
      const change={items:products.items,...totals,coupon_code:coupon?.code||"",coupon_discount:coupon?.discount||0,customer_name:customer.name,customer_phone:customer.phone,
        customer_email:customer.email,customer_cpf:customer.cpf,customer_birthday:customer.birthday,
        notes:safe(body.notes,2000),kitchen_dispatch_pending:pending,
      };
      const result=await client.entities.PosSale.updateMany(
        {id:saleId,organization_id:org,status:"open",table_status:"open",updated_date:sale.updated_date},
        {$set:change}
      );
      if (result.updated!==1) return json({error:"Mesa alterada por outro operador. Atualize."},409);
      const updated=rows(await client.entities.PosSale.filter({id:saleId,organization_id:org},{limit:1}))[0];
      return json({ok:true,sale:updated,total:updated?.total||totals.total,saved:true});
    }

    // The request ID is reused on network retries. Under simultaneous server calls,
    // lookup alone is not a distributed uniqueness guarantee; the UI locks submissions.
    const requestSignature=JSON.stringify({
      action,org,mode:body.mode,customer:body.customer,items:body.items,discount:body.discount,
      extra_fee:body.extra_fee,payment_method:body.payment_method,payment_parts:body.payment_parts,
      cash_received:body.cash_received,notes:body.notes,coupon_code:body.coupon_code,
    });
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(requestSignature));
    const fingerprint=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
    const existing=rows(await client.entities.PosSale.filter({organization_id:org,client_request_id:requestId},{limit:2}))[0];
    if (existing) {
      if (existing.request_fingerprint!==fingerprint) return json({error:"Esta tentativa já foi usada para outra venda."},409);
      return json({ok:true,sale:existing,already_saved:true,total:existing.total});
    }
    const mode=safe(body.mode,20);
    if (!["counter","pickup","delivery"].includes(mode)) return json({error:"Para mesas, selecione ou abra uma comanda."},400);
    const customer=readCustomer(body.customer||{},mode);
    const priced=await readAndPrice(client,org,body.items);
    const coupon=body.coupon_code?await lookupCoupon(client,org,body.coupon_code,priced.subtotal):null;
    const deliveryFee=mode==="delivery"?Number(profile?.delivery_fee_default||0):0;
    const totals=readDiscount(priced.subtotal,Number(body.discount||0)+Number(coupon?.discount||0),deliveryFee,body.extra_fee||0);
    const paid=action==="finalize";
    const payment=paid?normalizePayments(safe(body.payment_method,40),body.payment_parts,totals.total,body.cash_received,body.payment_confirmed):{
      payment_method:safe(body.payment_method,40)||"Pendente",payment_status:"pending",payment_parts:[],cash_received:0
    };
    const record={
      organization_id:org,sale_type:"counter",fulfillment_type:mode,
      customer_name:customer.name||"Balcão Express",customer_phone:customer.phone,customer_email:customer.email,
      customer_cpf:customer.cpf,customer_birthday:customer.birthday,
      address_district:customer.district,address_street:customer.street,address_number:customer.number,
      address_reference:customer.reference,address_city:customer.city,address_postal_code:customer.postal_code,
      scheduled_at:customer.scheduled_at||undefined,
      ...totals,coupon_code:coupon?.code||"",coupon_discount:coupon?.discount||0,items:priced.items,notes:safe(body.notes,2000),
      payment_method:payment.payment_method,payment_parts:payment.payment_parts,cash_received:payment.cash_received,
      payment_status:paid?"paid":"pending",paid_at:paid?now:undefined,
      status:paid?"completed":"open",operator_email:safe(user.email,200),opened_at:now,
      closed_at:paid?now:undefined,kitchen_dispatch_pending:true,
      client_request_id:requestId,request_fingerprint:fingerprint,
    };
    const sale=await client.entities.PosSale.create(record);
    let addressUpdated=false;
    if (mode==="delivery"&&body.customer?.default_address===true&&body.customer?.customer_record_id) {
      try {
        const updated=await client.entities.Customer.updateMany({
          id:safe(body.customer.customer_record_id,110),organization_id:org,phone:customer.phone,
        },{$set:{district:customer.district,street:customer.street,number:customer.number,reference:customer.reference,city:customer.city,postal_code:customer.postal_code}});
        addressUpdated=updated.updated===1;
      } catch(e) {console.error("pos_default_address_update_failed",e);}
    }
    return json({ok:true,sale,total:totals.total,created:true,address_updated:addressUpdated});
  } catch(e) {
    if (e instanceof OrderValidationError) return json({error:e.message},e.status||400);
    console.error("managePosSale failed",e);
    return json({error:"Não foi possível registrar a venda. Atualize a tela e tente novamente."},500);
  }
}

async function lookupCoupon(client:any,org:string,rawCode:any,subtotal:number) {
  const code=couponCode(rawCode);
  const matches=rows(await client.entities.PosCoupon.filter({organization_id:org,code},{limit:3}));
  if (matches.length!==1) throw new OrderValidationError("Cupom não encontrado.");
  return {code,discount:computeCoupon(matches[0],subtotal)};
}

async function readAndPrice(client:any,org:string,requested:any[],previous:any[]=[]) {
  if (!Array.isArray(requested)||requested.length===0||requested.length>40) throw new OrderValidationError("Quantidade de itens inválida.");
  const ids=[...new Set(requested.map(row=>String(row?.product_id||"")))].filter(Boolean);
  if (!ids.length||ids.length>40) throw new OrderValidationError("Selecione os produtos.");
  const [productsResult,groupsResult,categoriesResult]=await Promise.all([
    client.entities.Product.filter({organization_id:org,id:{$in:ids}},{limit:100}),
    client.entities.ComplementGroup.filter({organization_id:org,active:true},{limit:200}),
    client.entities.ProductCategory.filter({organization_id:org},{limit:300})
  ]);
  if(!checkCategories(rows(productsResult),rows(categoriesResult))) throw new OrderValidationError("Há produtos em grupos pausados ou indisponíveis.");
  const result=priceCart(requested,rows(productsResult),rows(groupsResult).filter(isComplementAvailable));
  const items=decorateLines(result.items,requested);
  // Preserve the kitchen identity of previously saved table lines, even when
  // product/customizer option ordering changed in newer UI versions.
  const normalized=items.map(item=>{
    const old=previous.find(old=>{
      if (String(old.product_id)!==item.product_id || String(old.notes||"")!==String(item.notes||"")) return false;
      const keys=parts=>parts.flatMap(g=>(g.options||[]).map(o=>String(g.group_id)+":"+String(o.id))).sort().join("|");
      return keys(old.selected_complements||[])===keys(item.selected_complements||[]);
    });
    return old?.line_key?{...item,line_key:String(old.line_key)}:item;
  });
  return {subtotal:result.subtotal,items:normalized};
}

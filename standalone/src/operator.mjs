import {randomUUID} from "node:crypto";
import {readRecords} from "./provider.mjs";
// Deliberately bounded projection. This is not a generic entity SDK or admin proxy.
const metadata=["id","organization_id","created_date","updated_date"];
const fields={
 NativeOrder:"ticket_number ticket_day fulfillment_type customer_name customer_phone table_label items subtotal total discount delivery_fee extra_fee payment_method payment_status status created_at paid_at scheduled_at confirmed_at received_at prep_started_at ready_at dispatched_at completed_at cancelled_at cancellation_reason notes cash_change_for address_street address_number address_district address_city address_reference address_postal_code",
 PosSale:"sale_type fulfillment_type table_label table_status customer_name customer_phone customer_email customer_cpf customer_birthday items subtotal total discount delivery_fee extra_fee payment_method payment_status payment_parts status operator_email opened_at closed_at paid_at scheduled_at notes kitchen_batches kitchen_revision kitchen_dispatch_pending coupon_code coupon_discount cash_received cancelled_at cancellation_reason address_street address_number address_district address_city address_reference address_postal_code",
 StoreProfile:"display_name slug public_slug business_vertical delivery_fee_default estimated_delivery_time payment_methods is_open accept_delivery accept_pickup accept_dine_in",
 Product:"category_id name description price item_kind service_duration_minutes image_url active available featured sort_order variations additionals stock_enabled stock_quantity min_stock_alert paused_until stock_control_mode",
 ProductCategory:"name sort_order active description paused_until",
 ComplementGroup:"name description active sort_order min_select max_select product_ids options paused_until",
 PosCoupon:"code discount_type value min_order max_discount active starts_at ends_at",
 Customer:"name phone district street number reference city postal_code national_id",
 Ingredient:"name unit active stock_quantity min_stock cost_per_unit notes",
 StockMovement:"item_kind item_id item_name direction quantity balance_before balance_after reason request_id operator_email created_at status"
};
const filters={
 NativeOrder:["id","status","fulfillment_type","payment_status"],
 PosSale:["id","status","sale_type","table_status","payment_status","fulfillment_type","kitchen_dispatch_pending"],
 StoreProfile:["id"],Product:["id","active","category_id","available"],ProductCategory:["id","active"],ComplementGroup:["id","active"],
 PosCoupon:["id","code","active"],Customer:["id","phone"],Ingredient:["id","active"],StockMovement:["id","item_kind","item_id","status"]
};
const allowedSort=new Set(["created_date","-created_date","updated_date","-updated_date","sort_order","-sort_order","opened_at","-opened_at","name"]);
const finite=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
function allowed(a,kind){
 if(a.access_role==="owner")return true;
 if(kind==="Ingredient"||kind==="StockMovement")return false;
 if(kind==="NativeOrder")return a.can_read_orders===true||a.permissions?.can_operate_pos===true||a.permissions?.can_operate_kitchen===true;
 if(kind==="PosSale"||kind==="StoreProfile")return a.permissions?.can_operate_pos===true||a.permissions?.can_operate_kitchen===true||a.can_read_orders===true;
 return a.permissions?.can_operate_pos===true;
}
export async function registerOperator(app,{authorized,Denied,forbidden,notFound}){
 const bad=m=>new Denied(400,m),conflict=m=>new Denied(409,m);
 const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
 app.post("/api/commerce/query/:kind",req=>authorized(req,async(c,a)=>{
  const kind=req.params.kind,b=req.body;
  if(!Object.hasOwn(fields,kind))throw notFound();
  if(!allowed(a,kind))throw forbidden();
  if(!object(b)||!object(b.filter)||!object(b.options??{}))throw bad("Consulta inválida.");
  const q=b.filter,o=b.options??{};
  if(q.organization_id!==a.organization_id)throw forbidden();
  const keys=Object.keys(q).filter(k=>k!=="organization_id");
  if(keys.some(k=>!filters[kind].includes(k)||!["string","boolean","number"].includes(typeof q[k])))throw bad("Filtro não disponível.");
  // Staff can look up a known phone only, not enumerate the customer directory.
  if(kind==="Customer"&&(!/^\d{10,13}$/.test(q.phone||"")))throw bad("Informe o telefone completo.");
  const limit=o.limit??100,skip=o.skip??0,sort=o.sort??"-created_date";
  if(!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(skip)||skip<0||skip>20000||(!allowedSort.has(sort)&&!(kind==="StockMovement"&&sort==="-created_at")))throw bad("Paginação inválida.");
  const projection=new Set([...metadata,...fields[kind].split(" "),...(kind==="Product"&&a.access_role==="owner"?["cost","recipe_ingredients"]:[])]);
  if(o.fields!==undefined&&(!Array.isArray(o.fields)||o.fields.some(k=>!projection.has(k))))throw bad("Campos não disponíveis.");
  const select=o.fields===undefined?[...projection]:[...new Set([...metadata,...o.fields])];
  const descending=sort.startsWith("-"),sortKey=descending?sort.slice(1):sort;
  const rows=(await readRecords(c,a.organization_id,kind)).filter(r=>keys.every(k=>r[k]===q[k]));
  rows.sort((x,y)=>{const v=sortKey==="sort_order"?Number(x[sortKey]||0)-Number(y[sortKey]||0):String(x[sortKey]??"").localeCompare(String(y[sortKey]??""));return (descending?-v:v)||String(x.id).localeCompare(String(y.id));});
  return {items:rows.slice(skip,skip+limit).map(r=>Object.fromEntries(select.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]))),has_more:skip+limit<rows.length};
 }));
 app.post("/api/commerce/coupons",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner")throw forbidden();
  const b=req.body;if(!object(b)||b.organization_id!==a.organization_id)throw forbidden();
  const code=typeof b.code==="string"?b.code.trim().toUpperCase():"";
  if(!/^[A-Z0-9_-]{3,30}$/.test(code)||!["percent","fixed"].includes(b.discount_type)||!finite(b.value,0.01,b.discount_type==="percent"?100:1000000)||!finite(b.min_order,0,1000000)||b.active!==true)throw bad("Cupom inválido.");
  if(Object.keys(b).some(k=>!["organization_id","code","discount_type","value","min_order","active"].includes(k)))throw bad("Campo não permitido.");
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[a.organization_id]);
  if((await c.query("SELECT 1 FROM lab_records WHERE organization_id=$1 AND kind='PosCoupon' AND payload->>'code'=$2",[a.organization_id,code])).rowCount)throw conflict("Já existe um cupom com esse código.");
  const id=randomUUID(),payload={code,discount_type:b.discount_type,value:b.value,min_order:b.min_order,active:true};
  await c.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,'PosCoupon',$3::jsonb)",[id,a.organization_id,JSON.stringify(payload)]);
  return {id,organization_id:a.organization_id,...payload};
 }));
 app.patch("/api/commerce/coupons/:id",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner")throw forbidden();
  const b=req.body;if(!object(b)||Object.keys(b).length!==1||typeof b.active!=="boolean"||typeof req.params.id!=="string"||req.params.id.length>120)throw bad("Situação inválida.");
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[a.organization_id]);
  const result=await c.query("UPDATE lab_records SET payload=payload||$1::jsonb,updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=$2 AND organization_id=$3 AND kind='PosCoupon' RETURNING id",[JSON.stringify({active:b.active}),req.params.id,a.organization_id]);
  if(result.rowCount!==1)throw notFound();
  return {ok:true,id:req.params.id,active:b.active};
 }));
}

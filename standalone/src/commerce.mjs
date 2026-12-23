import {invokePort,readRecords} from "./provider.mjs";
import {stampPreparationDeadline,readOrderAlerts,preparationMinutes} from "./preparation.mjs";
import {recordOrderEvents} from "./order-events.mjs";
import {StockError} from "../ported/stockRules.mjs";
import {applyNativeOrderStock,reverseNativeOrderStock} from "./native-stock.mjs";
import getPublicMenu from "../ported/getPublicMenu/entry.mjs";
import createNativeOrder from "../ported/createNativeOrder/entry.mjs";
import manageKitchen from "../ported/manageKitchen/entry.mjs";
import manageBoardOrder from "../ported/manageBoardOrder/entry.mjs";
import managePosSale from "../ported/managePosSale/entry.mjs";
import getMyDeliveryPermissions from "../ported/getMyDeliveryPermissions/entry.mjs";
import {buildNativeReceipts,summarizeReceipts} from "../ported/nativeFinanceModel.mjs";
import manageMerchantCatalog from "../ported/manageMerchantCatalog/entry.mjs";
import manageCatalogPause from "../ported/manageCatalogPause/entry.mjs";
import manageStoreAvailability from "../ported/manageStoreAvailability/entry.mjs";
import manageStoreSchedule from "../ported/manageStoreSchedule/entry.mjs";
import manageDeliveryZones from "../ported/manageDeliveryZones/entry.mjs";
import manageStoreBranding from "../ported/manageStoreBranding/entry.mjs";
import manageStoreDetails from "../ported/manageStoreDetails/entry.mjs";
import manageGeneralSettings from "../ported/manageGeneralSettings/entry.mjs";
import createServiceRequest from "../ported/createServiceRequest/entry.mjs";
import manageServiceRequests from "../ported/manageServiceRequests/entry.mjs";
const publicHandlers={getPublicMenu,createNativeOrder,createServiceRequest};
const protectedHandlers={manageKitchen,manageBoardOrder,managePosSale,getMyDeliveryPermissions,manageMerchantCatalog,manageCatalogPause,manageStoreAvailability,manageStoreSchedule,manageDeliveryZones,manageStoreBranding,manageStoreDetails,manageGeneralSettings,manageServiceRequests};
export async function registerCommerce(app,{tx,authorized,Denied,forbidden,notFound}){
 const bad=message=>new Denied(400,message);
 const asRequest=(name,body)=>new Request("http://fature.invalid/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 const validateBody=body=>{if(!body||typeof body!=="object"||Array.isArray(body))throw bad("Solicitação inválida.");};
 async function run(c,org,account,name,handler,body){
  const req=asRequest(name,body),response=await invokePort({c,org,account,req,name,handler}),data=await response.json();
  if(!response.ok)throw new Denied(response.status,typeof data.error==="string"?data.error:"Operação não concluída.");
  return data;
 }
 for(const [name,handler] of Object.entries(publicHandlers)){
  app.post("/api/public/"+name,{bodyLimit:name==="createNativeOrder"?100000:name==="createServiceRequest"?6000:2000},async req=>{
   const body=req.body;validateBody(body);
   const slug=typeof body.slug==="string"?body.slug.trim().toLowerCase():"";
   if(!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug))throw bad("Identificador da loja inválido.");
   if(name==="createNativeOrder"&&(!/^[a-z0-9-]{16,100}$/i.test(body.client_request_id||"")||typeof body.expected_total!=="number"||!Number.isFinite(body.expected_total)))throw bad("Confirme o total e o identificador da tentativa.");
   return tx(async c=>{
    const found=(await c.query("SELECT organization_id FROM lab_store_directory WHERE slug=$1",[slug])).rows[0];
    if(!found)throw notFound();
    const org=found.organization_id;
    await c.query("SELECT set_config('fature.organization_id',$1,true)",[org]);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[org]);
    const data=await run(c,org,null,name,handler,{...body,slug});
    if(name==="getPublicMenu"&&data.store)Object.assign(data.store,{whatsapp_number:"",show_whatsapp_button:false,show_whatsapp_after_order:false});
    if(name==="createNativeOrder"&&data.duplicate!==true){
     try{await applyNativeOrderStock(c,org,data.order_id);}
     catch(e){if(e instanceof StockError)throw new Denied(409,"Estoque indisponível para este pedido.");throw e;}
     if(data.status==="preparing")await stampPreparationDeadline(c,org,data.order_id);
     await recordOrderEvents(c,org,data.order_id,{created:true});
    }
    return data;
   });
  });
 }
 for(const [name,handler] of Object.entries(protectedHandlers)){
  app.post("/api/commerce/"+name,{bodyLimit:120000},req=>authorized(req,async(c,a)=>{
   const body=req.body;validateBody(body);
   if(body.organization_id!==a.organization_id)throw forbidden();
   // Serialize commercial mutations per tenant in addition to the session lock.
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[a.organization_id]);
   if(name==="managePosSale"&&body.action==="open_table"&&typeof body.client_request_id==="string"){
    // The original open-table lookup only includes open tables. Preserve an existing
    // completed request instead of creating a second table or leaking a uniqueness error.
    const previous=(await c.query("SELECT payload FROM lab_records WHERE organization_id=$1 AND kind='PosSale' AND payload->>'client_request_id'=$2",[a.organization_id,body.client_request_id])).rows[0];
    if(previous&&previous.payload.table_status!=="open")throw new Denied(409,"Tentativa já concluída. Atualize a tela.");
   }
   if(name==="manageGeneralSettings"&&(body.flags?.show_whatsapp_button===true||body.flags?.show_whatsapp_after_order===true))throw bad("WhatsApp está desativado nesta versão.");
   if(name==="manageStoreDetails"){
    if(body.data?.whatsapp_number)throw bad("WhatsApp está desativado nesta versão.");
    if(a.access_role!=="owner")throw forbidden();
    const slug=typeof body.data?.public_slug==="string"?body.data.public_slug.trim().toLowerCase():"";
    if(!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug)||["operacao","api","health","assets"].includes(slug))throw bad("Link curto inválido ou reservado.");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,1))",[slug]);
    const existing=(await c.query("SELECT organization_id FROM lab_store_directory WHERE slug=$1",[slug])).rows[0];
    if(existing&&existing.organization_id!==a.organization_id)throw new Denied(409,"Este link já pertence a outra empresa.");
    await c.query("INSERT INTO lab_store_directory(slug,organization_id) VALUES($1,$2) ON CONFLICT (slug) DO NOTHING",[slug,a.organization_id]);
   }
   const data=await run(c,a.organization_id,a,name,handler,body);
   if(name==="manageBoardOrder"&&body.action==="cancel"){
    try{await reverseNativeOrderStock(c,a.organization_id,String(body.id),a);}
    catch(e){if(e instanceof StockError)throw new Denied(409,"Não foi possível conciliar o estoque deste pedido.");throw e;}
   }
   if((name==="manageKitchen"&&body.source==="native")||(name==="manageBoardOrder"&&body.action==="cancel")){
    if(name==="manageKitchen"&&data.status==="preparing")await stampPreparationDeadline(c,a.organization_id,String(body.id));
    const notice=await recordOrderEvents(c,a.organization_id,String(body.id));
    if(notice)data.notification_status=notice;
   }
   return data;
  }));
 }
 app.get("/api/commerce/orders",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner"&&!a.can_read_orders)throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[a.organization_id])).rowCount)throw forbidden();
  return {items:await readRecords(c,a.organization_id,"NativeOrder")};
 }));
 // Read-only operational feed; no names, phone numbers, message body or external delivery.
 app.get("/api/commerce/order-events",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner"&&a.can_read_orders!==true&&a.permissions?.can_operate_kitchen!==true&&a.permissions?.can_operate_pos!==true)throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  const after=req.query?.after??"0";
  if(typeof after!=="string"||!/^(0|[1-9][0-9]{0,18})$/.test(after)||BigInt(after)>9223372036854775807n)throw bad("Cursor inválido.");
  const {rows}=await c.query("SELECT event_id::text AS event_id,order_id,event_type,fulfillment_type,whatsapp_state,created_at FROM lab_order_events e WHERE e.organization_id=$1 AND e.event_id>$2::bigint ORDER BY e.event_id LIMIT 101",[a.organization_id,after]);
  const items=rows.slice(0,100);
  return {items,next_cursor:items.at(-1)?.event_id??after,has_more:rows.length>100};
 }));
 app.get("/api/commerce/order-alerts",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner"&&a.can_read_orders!==true&&a.permissions?.can_operate_kitchen!==true&&a.permissions?.can_operate_pos!==true)throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  return readOrderAlerts(c,a.organization_id);
 }));
 app.get("/api/commerce/pos-sales",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner"&&a.permissions?.can_operate_pos!==true&&a.permissions?.can_operate_kitchen!==true)throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[a.organization_id])).rowCount)throw forbidden();
  return {items:await readRecords(c,a.organization_id,"PosSale")};
 }));
 app.get("/api/commerce/store-settings",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner")throw forbidden();
  const profiles=await readRecords(c,a.organization_id,"StoreProfile");
  if(profiles.length!==1)throw new Denied(409,"Perfil de loja indisponível. Contate o suporte.");
  const p=profiles[0],data={};
  for(const k of ["display_name","phone","document","address_street","address_number","address_district","address_city","address_postal_code","estimated_delivery_time"])data[k]=typeof p[k]==="string"?p[k]:"";
  return {updated_date:p.updated_date,data:{...data,preparation_minutes:preparationMinutes(p.preparation_minutes),whatsapp_number:"",public_slug:p.public_slug||p.slug||"",min_order_value:p.min_order_value??0,delivery_fee_default:p.delivery_fee_default===null?null:p.delivery_fee_default??0,primary_color:p.primary_color||"#166534",is_open:p.is_open===true,accept_delivery:p.accept_delivery===true,accept_pickup:p.accept_pickup===true,accept_dine_in:p.accept_dine_in===true,business_vertical:p.business_vertical||"food",service_booking_enabled:p.service_booking_enabled===true,payment_methods:Array.isArray(p.payment_methods)?p.payment_methods:[]}};
 }));
 app.get("/api/commerce/finance",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner")throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[a.organization_id])).rowCount)throw forbidden();
  const receipts=buildNativeReceipts(await readRecords(c,a.organization_id,"NativeOrder"),await readRecords(c,a.organization_id,"PosSale"),a.organization_id);
  return {scope:"native_and_pos",...summarizeReceipts(receipts)};
 }));
}


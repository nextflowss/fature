import {invokePort,readRecords} from "./provider.mjs";
import getPublicMenu from "../ported/getPublicMenu/entry.mjs";
import createNativeOrder from "../ported/createNativeOrder/entry.mjs";
import manageKitchen from "../ported/manageKitchen/entry.mjs";
import manageBoardOrder from "../ported/manageBoardOrder/entry.mjs";
import {buildNativeReceipts,summarizeReceipts} from "../ported/nativeFinanceModel.mjs";
const publicHandlers={getPublicMenu,createNativeOrder};
const protectedHandlers={manageKitchen,manageBoardOrder};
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
  app.post("/api/public/"+name,{bodyLimit:name==="createNativeOrder"?100000:2000},async req=>{
   const body=req.body;validateBody(body);
   const slug=typeof body.slug==="string"?body.slug.trim().toLowerCase():"";
   if(!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug))throw bad("Identificador da loja inválido.");
   if(name==="createNativeOrder"&&(!/^[a-z0-9-]{16,100}$/i.test(body.client_request_id||"")||typeof body.expected_total!=="number"||!Number.isFinite(body.expected_total)))throw bad("Confirme o total e o identificador da tentativa.");
   return tx(async c=>{
    const found=(await c.query("SELECT organization_id FROM lab_store_directory WHERE slug=$1",[slug])).rows[0];
    if(!found)throw notFound();
    const org=found.organization_id;
    await c.query("SELECT set_config('fature.organization_id',$1,true)",[org]);
    if(name==="createNativeOrder")await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[org]);
    return run(c,org,null,name,handler,{...body,slug});
   });
  });
 }
 for(const [name,handler] of Object.entries(protectedHandlers)){
  app.post("/api/commerce/"+name,req=>authorized(req,async(c,a)=>{
   const body=req.body;validateBody(body);
   if(body.organization_id!==a.organization_id)throw forbidden();
   if(name==="manageKitchen"&&body.source!=="native")throw new Denied(501,"PDV ainda não migrado.");
   // Serialize commercial mutations per tenant in addition to the session lock.
   await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[a.organization_id]);
   return run(c,a.organization_id,a,name,handler,body);
  }));
 }
 app.get("/api/commerce/orders",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner"&&!a.can_read_orders)throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[a.organization_id])).rowCount)throw forbidden();
  return {items:await readRecords(c,a.organization_id,"NativeOrder")};
 }));
 app.get("/api/commerce/finance",req=>authorized(req,async(c,a)=>{
  if(a.access_role!=="owner")throw forbidden();
  if(req.query?.organization_id!==undefined&&req.query.organization_id!==a.organization_id)throw forbidden();
  if(!(await c.query("SELECT 1 FROM organizations WHERE id=$1 AND active=true",[a.organization_id])).rowCount)throw forbidden();
  const receipts=buildNativeReceipts(await readRecords(c,a.organization_id,"NativeOrder"),[],a.organization_id);
  return {scope:"native_only",...summarizeReceipts(receipts)};
 }));
}

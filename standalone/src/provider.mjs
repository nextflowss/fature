import {AsyncLocalStorage} from "node:async_hooks";
import {randomUUID} from "node:crypto";
const scope=new AsyncLocalStorage();
const kinds=new Set(["StoreProfile","Product","ProductCategory","ComplementGroup","DeliveryZone","NativeOrder","PosSale","PosCoupon","Customer"]);
const permitted={
 StoreProfile:new Set(["ticket_day","ticket_last_number","ticket_started_at"]),
 NativeOrder:new Set(["status","prep_started_at","ready_at","dispatched_at","completed_at","payment_status","paid_at","cancellation_reason","cancelled_at"]),
 PosSale:new Set(["status","payment_status","payment_method","payment_parts","cash_received","paid_at","closed_at","table_status","items","subtotal","discount","delivery_fee","extra_fee","total","coupon_code","coupon_discount","customer_name","customer_phone","customer_email","customer_cpf","customer_birthday","notes","kitchen_dispatch_pending","cancellation_reason","cancelled_at","kitchen_batches","kitchen_revision"]),
 Customer:new Set(["district","street","number","reference","city","postal_code"])
};
const own=(o,k)=>Object.hasOwn(o,k);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function match(row,query){
 return Object.entries(query).every(([key,value])=>{
  const actual=row[key];
  if(value&&typeof value==="object"&&!Array.isArray(value)){
   const keys=Object.keys(value);
   if(keys.length===1&&keys[0]==="$exists"&&typeof value.$exists==="boolean")return own(row,key)===value.$exists;
   if(keys.length===1&&keys[0]==="$in"&&Array.isArray(value.$in))return Array.isArray(actual)?actual.some(a=>value.$in.some(b=>same(a,b))):value.$in.some(b=>same(actual,b));
   throw Error("Unsupported provider query operator");
  }
  return same(actual,value);
 });
}
function record(row){return {...row.payload,id:row.id,organization_id:row.organization_id,created_date:row.created_at.toISOString(),updated_date:row.updated_at.toISOString()};}
function listResult(rows,query,opts={}){
 if(!query||typeof query!=="object"||Array.isArray(query))throw Error("Invalid provider query");
 const selected=rows.filter(row=>match(row,query)),limit=opts.limit??100;
 if(!Number.isInteger(limit)||limit<1||limit>500)throw Error("Unsupported provider limit");
 if(opts.sort){
  const key=opts.sort;if(key!=="sort_order")throw Error("Unsupported provider sort");
  selected.sort((a,b)=>Number(a[key]||0)-Number(b[key]||0)||String(a.id).localeCompare(String(b.id)));
 }
 return {items:selected.slice(0,limit).map(row=>Array.isArray(opts.fields)?Object.fromEntries(opts.fields.filter(k=>own(row,k)).map(k=>[k,row[k]])):row),has_more:selected.length>limit};
}
export async function readRecords(c,org,kind){
 if(!kinds.has(kind))throw Error("Unsupported entity");
 const r=await c.query("SELECT id,organization_id,payload,created_at,updated_at FROM lab_records WHERE organization_id=$1 AND kind=$2 ORDER BY id LIMIT 20001",[org,kind]);
 if(r.rowCount>20000)throw Error("Lab record limit exceeded");
 return r.rows.map(record);
}
export function createClientFromRequest(req){
 const state=scope.getStore();
 if(!state||state.req!==req)throw Error("Provider called outside authorized scope");
 return state.client;
}
export async function invokePort({c,org,account,req,name,handler}){
 const isPublic=["getPublicMenu","createNativeOrder"].includes(name);
 if(!isPublic&&!account)throw Error("Protected provider requires authenticated account");
 const allowedKinds=isPublic?new Set(["StoreProfile","Product","ProductCategory","ComplementGroup","DeliveryZone",...(name==="createNativeOrder"?["NativeOrder"]:[])]):new Set(name==="managePosSale"?["StoreProfile","Product","ProductCategory","ComplementGroup","PosSale","PosCoupon","Customer"]:name==="manageKitchen"?["NativeOrder","PosSale"]:name==="getMyDeliveryPermissions"?[]:["NativeOrder"]);
 const active=(await c.query("SELECT active FROM organizations WHERE id=$1",[org])).rows[0]?.active===true;
 const user=account?{id:account.id,email:account.email,role:"user"}:null;
 const membership=account?{id:account.id,organization_id:org,user_email:account.email,access_role:account.access_role,active:account.active,
  ...Object.fromEntries(["can_operate_pos","can_operate_kitchen","can_close_table","can_cancel_orders","can_adjust_items","can_change_payment"].map(k=>[k,account.permissions?.[k]===true]))}:null;
 const entities={
  Tenant:{filter:async(q,o)=>listResult(active?[{id:org,organization_id:org,active:true}]:[],q,o)},
  TenantMembership:{filter:async(q,o)=>listResult(membership?[membership]:[],q,o)}
 };
 for(const kind of allowedKinds){
  entities[kind]={
   filter:async(q,o)=>listResult(await readRecords(c,org,kind),q,o),
   updateMany:async(q,patch)=>{
    const canUpdate=(name==="createNativeOrder"&&kind==="StoreProfile")||(name==="manageBoardOrder"&&kind==="NativeOrder")||(name==="manageKitchen"&&["NativeOrder","PosSale"].includes(kind))||(name==="managePosSale"&&["PosSale","Customer"].includes(kind));
    if(!canUpdate||
       !q?.id||typeof q.id!=="string"||q.organization_id!==org||!patch?.$set||Object.keys(patch).length!==1||
       Object.keys(patch.$set).some(k=>!permitted[kind]?.has(k)))throw Error("Provider update denied");
    const r=await c.query("SELECT id,organization_id,payload,created_at,updated_at FROM lab_records WHERE id=$1 AND organization_id=$2 AND kind=$3 FOR UPDATE",[q.id,org,kind]);
    if(r.rowCount!==1||!match(record(r.rows[0]),q))return {updated:0};
    // The original handler treats updating the saved customer address as optional.
    // A rejected optional SQL write must not leave the enclosing sale transaction aborted.
    const optional=name==="managePosSale"&&kind==="Customer";
    if(optional)await c.query("SAVEPOINT pos_customer_address");
    try{
     const u=await c.query("UPDATE lab_records SET payload=payload||$1::jsonb,updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=$2 AND organization_id=$3 AND kind=$4",[JSON.stringify(patch.$set),q.id,org,kind]);
     if(optional)await c.query("RELEASE SAVEPOINT pos_customer_address");
     return {updated:u.rowCount};
    }catch(e){
     if(optional){await c.query("ROLLBACK TO SAVEPOINT pos_customer_address");await c.query("RELEASE SAVEPOINT pos_customer_address");}
     throw e;
    }
   },
   create:async(fields)=>{
    const native=name==="createNativeOrder"&&kind==="NativeOrder",pos=name==="managePosSale"&&kind==="PosSale";
    if((!native&&!pos)||fields.organization_id!==org||!fields.client_request_id||(native&&!fields.request_fingerprint)||(pos&&fields.sale_type!=="table"&&!fields.request_fingerprint))throw Error("Provider create denied");
    const {organization_id,...payload}=fields;
    if(["id","created_date","updated_date"].some(k=>own(payload,k)))throw Error("Invalid provider create metadata");
    const r=await c.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb) RETURNING id,organization_id,payload,created_at,updated_at",[randomUUID(),org,kind,JSON.stringify(payload)]);
    return record(r.rows[0]);
   }
  };
 }
 // Lab-only diagnostic codes: never print payloads, credentials or SQL detail.
 for(const [kind,entity] of Object.entries(entities)){
  for(const method of ["filter","updateMany","create"]){
   if(typeof entity[method]!=="function")continue;
   const fn=entity[method];
   entity[method]=async(...args)=>{try{return await fn(...args);}catch(e){
    const code=typeof e?.code==="string"&&/^[A-Z0-9_]{1,30}$/.test(e.code)?e.code:"LOCAL_CONTRACT";
    const constraint=typeof e?.constraint==="string"&&/^[a-z0-9_]{1,80}$/.test(e.constraint)?e.constraint:"none";
    console.error("FATURE_PORT_DIAGNOSTIC",name,kind,method,code,constraint);
    throw e;
   }};
  }
 }
 const client={asServiceRole:{entities},auth:{me:async()=>user},functions:{invoke:async(n,body)=>{
  if(n!=="nexWhatsAppCommerce"||body?.action!=="order_status_notification"||body.organization_id!==org)throw Error("Integration not enabled in lab");
  return {data:{skipped:true,reason:"isolated_lab_no_external_messages"}};
 }}};
 return scope.run({req,client},()=>handler(req));
}

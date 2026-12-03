import {randomUUID} from "node:crypto";
import {hasNativeStockHistory} from "./native-stock.mjs";
import {adjustBalance,checkUnit,roundStock,StockError} from "../ported/stockRules.mjs";

const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
const keys=(v,allowed)=>object(v)&&Object.keys(v).every(k=>allowed.includes(k));
const identifier=v=>typeof v==="string"&&/^[a-f0-9-]{36}$/i.test(v);
const numeric=(v,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=max&&roundStock(v)===v;
const revision=v=>typeof v==="string"&&v.length<=50&&Number.isFinite(Date.parse(v));

// Dedicated synthetic-lab endpoints, not a general entity mutation API.
// The existing authorized() transaction sets tenant scope and validates the session.
export async function registerStock(app,{authorized,Denied,forbidden,notFound}){
 const bad=m=>new Denied(400,m),conflict=m=>new Denied(409,m);
 const owner=(a,b)=>{if(a.access_role!=="owner"||!object(b)||b.organization_id!==a.organization_id)throw forbidden();};
 const lock=async(c,org)=>c.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text,0))",[org]);
 async function row(c,org,kind,id){
  const r=await c.query("SELECT id,payload,updated_at FROM lab_records WHERE id=$1 AND organization_id=$2 AND kind=$3 FOR UPDATE",[id,org,kind]);
  if(r.rowCount!==1)throw notFound();
  return r.rows[0];
 }
 async function insert(c,org,kind,id,payload){
  await c.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb)",[id,org,kind,JSON.stringify(payload)]);
 }
 async function update(c,org,kind,id,patch){
  const r=await c.query("UPDATE lab_records SET payload=payload||$1::jsonb,updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=$2 AND organization_id=$3 AND kind=$4",[JSON.stringify(patch),id,org,kind]);
  if(r.rowCount!==1)throw conflict("Registro alterado. Atualize a tela.");
 }
 app.post("/api/commerce/manageIngredient",{bodyLimit:8000},req=>authorized(req,async(c,a)=>{
  const b=req.body;owner(a,b);
  if(!keys(b,["organization_id","id","expected_updated_date","data"])||!keys(b.data,["name","unit","cost_per_unit","min_stock","active","notes"]))throw bad("Campo de cadastro não permitido.");
  const d=b.data;
  if(typeof d.name!=="string"||d.name.trim().length<2||d.name.trim().length>180||!checkUnit(d.unit)||!numeric(d.cost_per_unit,1000000)||!numeric(d.min_stock,100000000)||typeof d.active!=="boolean"||typeof d.notes!=="string"||d.notes.length>500)throw bad("Confira nome, unidade, custo e limite mínimo.");
  if(b.id!==undefined&&b.id!==""&&!identifier(b.id))throw bad("Identificador inválido.");
  const patch={name:d.name.trim(),unit:d.unit,cost_per_unit:d.cost_per_unit,min_stock:d.min_stock,active:d.active,notes:d.notes.trim()};
  const org=a.organization_id;await lock(c,org);
  if(b.id){
   if(!revision(b.expected_updated_date))throw bad("Confirme a revisão do cadastro.");
   const old=await row(c,org,"Ingredient",b.id);
   if(old.updated_at.toISOString()!==b.expected_updated_date)throw conflict("Cadastro alterado. Atualize a tela.");
   if(old.payload.unit!==patch.unit){
    const linked=await c.query("SELECT 1 FROM lab_records WHERE organization_id=$1 AND kind='Product' AND payload->'recipe_ingredients' @> $2::jsonb LIMIT 1",[org,JSON.stringify([{ingredient_id:b.id}])]);
    if(Number(old.payload.stock_quantity||0)!==0||linked.rowCount||await hasNativeStockHistory(c,org,b.id))throw conflict("Unidade vinculada a saldo ou ficha técnica. Cadastre outro insumo.");
   }
   await update(c,org,"Ingredient",b.id,patch);
   return {ok:true,id:b.id,updated:true};
  }
  if(b.expected_updated_date!==undefined&&b.expected_updated_date!=="")throw bad("Revisão inesperada na criação.");
  const id=randomUUID();await insert(c,org,"Ingredient",id,{...patch,stock_quantity:0});
  return {ok:true,id,created:true};
 }));
 app.post("/api/commerce/manageCatalogStock",{bodyLimit:8000},req=>authorized(req,async(c,a)=>{
  const b=req.body;owner(a,b);
  if(!keys(b,["organization_id","item_kind","item_id","direction","quantity","reason","request_id","expected_updated_date"])||!["ingredient","product"].includes(b.item_kind)||!identifier(b.item_id)||!identifier(b.request_id)||!["entry","exit","set"].includes(b.direction)||!numeric(b.quantity,10000000)||(b.direction!=="set"&&b.quantity===0)||typeof b.reason!=="string"||b.reason.trim().length<3||b.reason.trim().length>200||!revision(b.expected_updated_date))throw bad("Dados de movimentação inválidos.");
  const org=a.organization_id,kind=b.item_kind==="ingredient"?"Ingredient":"Product",reason=b.reason.trim();
  await lock(c,org);
  const previous=await c.query("SELECT id,payload FROM lab_records WHERE organization_id=$1 AND kind='StockMovement' AND payload->>'request_id'=$2",[org,b.request_id]);
  if(previous.rowCount){
   const p=previous.rows[0],m=p.payload;
   if(m.status!=="applied"||m.item_kind!==b.item_kind||m.item_id!==b.item_id||m.direction!==b.direction||m.quantity!==b.quantity||m.reason!==reason)throw conflict("Identificador da operação já utilizado com outros dados.");
   return {ok:true,already_applied:true,balance:m.balance_after,movement_id:p.id};
  }
  const item=await row(c,org,kind,b.item_id);
  if(kind==="Product"&&(item.payload.stock_enabled!==true||item.payload.item_kind==="service"))throw conflict("Ative o controle de estoque deste produto.");
  if(item.updated_at.toISOString()!==b.expected_updated_date)throw conflict("Estoque modificado. Atualize a lista.");
  let balance;
  try{balance=adjustBalance(item.payload.stock_quantity??0,b.direction,b.quantity);}
  catch(e){if(e instanceof StockError)throw new Denied(e.status,e.message);throw e;}
  // Balance and immutable applied movement commit or roll back together.
  const id=randomUUID();
  await update(c,org,kind,b.item_id,{stock_quantity:balance.after});
  await insert(c,org,"StockMovement",id,{item_kind:b.item_kind,item_id:b.item_id,item_name:String(item.payload.name||"").slice(0,200),direction:b.direction,quantity:b.quantity,balance_before:balance.before,balance_after:balance.after,reason,request_id:b.request_id,operator_email:a.email,created_at:new Date().toISOString(),status:"applied"});
  return {ok:true,balance:balance.after,delta:balance.delta,movement_id:id};
 }));
}

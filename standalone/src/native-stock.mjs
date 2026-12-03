import {randomUUID} from "node:crypto";
import {planIngredientConsumption,planIngredientReversal,StockError} from "../ported/stockRules.mjs";

const conflict=()=>new StockError("Não foi possível conciliar o estoque deste pedido.",409);
const movementKind="StockMovement";

// Only called inside the commerce transaction, after acquiring the tenant lock.
async function ingredients(c,org,ids){
 if(!ids.length)return [];
 const {rows}=await c.query(
  "SELECT id,payload FROM lab_records WHERE organization_id=$1 AND kind='Ingredient' AND id::text=ANY($2::text[]) ORDER BY id FOR UPDATE",[org,ids]);
 return rows.map(({id,payload:p})=>({id,stock_quantity:p.stock_quantity,active:p.active,name:p.name}));
}

async function writeMovement(c,org,order,line,ingredient,origin,account){
 const result=await c.query(
  "UPDATE lab_records SET payload=jsonb_set(payload,'{stock_quantity}',to_jsonb($1::numeric)),updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 millisecond') WHERE organization_id=$2 AND kind='Ingredient' AND id=$3",
  [line.balance_after,org,line.ingredient_id]);
 if(result.rowCount!==1)throw conflict();
 const debit=origin==="native_debit",id=randomUUID();
 const payload={origin,order_id:order,item_kind:"ingredient",item_id:line.ingredient_id,item_name:String(ingredient.name??"").slice(0,200),
  direction:debit?"exit":"entry",quantity:line.quantity,balance_before:line.balance_before,balance_after:line.balance_after,
  reason:debit?"Consumo de pedido nativo":"Estorno de pedido nativo",request_id:origin+":"+order+":"+line.ingredient_id,
  ...(account?{operator_email:account.email}:{}),...(debit?{}:{reverses_movement_id:line.debit_id}),
  created_at:new Date().toISOString(),status:"applied"};
 await c.query("INSERT INTO lab_records(id,organization_id,kind,payload) VALUES($1,$2,$3,$4::jsonb)",[id,org,movementKind,JSON.stringify(payload)]);
}

export async function applyNativeOrderStock(c,org,order){
 const result=await c.query("SELECT payload FROM lab_records WHERE organization_id=$1 AND kind='NativeOrder' AND id=$2",[org,order]);
 const items=result.rows[0]?.payload?.items;
 if(!Array.isArray(items))throw conflict();
 const productRows=(await c.query("SELECT id,payload FROM lab_records WHERE organization_id=$1 AND kind='Product' AND id::text=ANY($2::text[])",
  [org,[...new Set(items.map(i=>i.product_id))]])).rows;
 const products=new Map(productRows.map(x=>[x.id,x.payload]));
 const lines=items.map(i=>{
  const p=products.get(i.product_id);
  if(!p)throw conflict();
  return {quantity:i.quantity,recipe_ingredients:p.recipe_ingredients};
 });
 const ids=[...new Set(lines.flatMap(l=>Array.isArray(l.recipe_ingredients)?l.recipe_ingredients.map(x=>x?.ingredient_id).filter(x=>typeof x==="string"):[]))];
 const available=await ingredients(c,org,ids);
 const moves=planIngredientConsumption(lines,available);
 const byId=new Map(available.map(x=>[x.id,x]));
 for(const move of moves)await writeMovement(c,org,order,move,byId.get(move.ingredient_id),"native_debit");
}

export async function reverseNativeOrderStock(c,org,order,account){
 const {rows}=await c.query(
  "SELECT id,payload FROM lab_records WHERE organization_id=$1 AND kind='StockMovement' AND payload->>'order_id'=$2 AND payload->>'origin' IN ('native_debit','native_reversal')",[org,order]);
 const debits=rows.filter(x=>x.payload.origin==="native_debit").map(x=>({debit_id:x.id,ingredient_id:x.payload.item_id,quantity:x.payload.quantity}));
 const restored=rows.filter(x=>x.payload.origin==="native_reversal").map(x=>x.payload.reverses_movement_id);
 const available=await ingredients(c,org,debits.map(d=>d.ingredient_id));
 const moves=planIngredientReversal(debits,available,restored);
 const byId=new Map(available.map(x=>[x.id,x]));
 for(const move of moves)await writeMovement(c,org,order,move,byId.get(move.ingredient_id),"native_reversal",account);
}

export async function hasNativeStockHistory(c,org,id){
 return (await c.query(
  "SELECT 1 FROM lab_records WHERE organization_id=$1 AND kind='StockMovement' AND payload->>'item_id'=$2 AND payload->>'origin'='native_debit' LIMIT 1",[org,id])).rowCount>0;
}

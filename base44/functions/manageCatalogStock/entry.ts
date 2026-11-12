import { createClientFromRequest } from "npm:@base44/sdk@0.8.59";
import { adjustBalance, StockError } from "./stockRules.mjs";

const rows=r=>Array.isArray(r)?r:(Array.isArray(r?.items)?r.items:[]);
const json=(body,status=200)=>Response.json(body,{status});
const safe=(value,max=200)=>String(value??"").trim().slice(0,max);

export default async function(req:Request):Promise<Response> {
  if(req.method!=="POST")return json({error:"Método não permitido."},405);
  try {
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return json({error:"Faça login para continuar."},401);
    if(user.role!=="admin")return json({error:"Somente administradores podem movimentar estoque."},403);
    const text=await req.text();
    if(!text||text.length>8000)return json({error:"Solicitação inválida."},413);
    let b;
    try{b=JSON.parse(text);}catch{return json({error:"Dados inválidos."},400);}
    const org=safe(b.organization_id,120),kind=safe(b.item_kind,20),itemId=safe(b.item_id,100),
      direction=safe(b.direction,20),reason=safe(b.reason,200),requestId=safe(b.request_id,110),
      expected=safe(b.expected_updated_date,100);
    if(!org||!itemId||!["ingredient","product"].includes(kind)||!["entry","exit","set"].includes(direction)
       ||reason.length<3||!/^[a-f0-9-]{20,100}$/i.test(requestId)||!expected)
      return json({error:"Dados de movimentação incompletos ou inválidos."},400);
    const quantity=Number(b.quantity);
    const entity=kind==="ingredient"?base44.asServiceRole.entities.Ingredient:base44.asServiceRole.entities.Product;
    const ledger=base44.asServiceRole.entities.StockMovement;
    const records=rows(await ledger.filter({organization_id:org,request_id:requestId},{limit:2}));
    if(records.length){
      const existing=records[0];
      if(existing.item_kind!==kind||existing.item_id!==itemId||existing.direction!==direction||existing.quantity!==quantity)
        return json({error:"Identificador da operação já utilizado com outros dados."},409);
      if(existing.status==="applied")return json({ok:true,already_applied:true,balance:existing.balance_after,movement:existing});
      return json({error:"Existe uma movimentação pendente de conferência. Atualize o estoque antes de repetir.",requires_reconciliation:true},409);
    }
    const item=rows(await entity.filter({organization_id:org,id:itemId},{limit:1}))[0];
    if(!item)return json({error:"Item não localizado nesta empresa."},404);
    if(kind==="product"&&item.stock_enabled!==true)return json({error:"Ative o controle de estoque deste item primeiro."},409);
    if(item.updated_date!==expected)return json({error:"Estoque foi modificado por outra pessoa. Atualize a lista antes de registrar."},409);
    const balance=adjustBalance(item.stock_quantity||0,direction,quantity);
    const now=new Date().toISOString();
    const movement=await ledger.create({
      organization_id:org,item_kind:kind,item_id:itemId,item_name:safe(item.name,200),
      direction,quantity,balance_before:balance.before,balance_after:balance.after,
      reason,request_id:requestId,operator_email:safe(user.email,200),created_at:now,status:"pending",
    });
    const updated=await entity.updateMany(
      {id:itemId,organization_id:org,updated_date:expected},
      {$set:{stock_quantity:balance.after}}
    );
    if(updated.updated!==1) {
      await ledger.update(movement.id,{status:"rejected",updated_at:new Date().toISOString()}).catch(e=>console.error("catalog_stock_rejection_log",e));
      return json({error:"Saldo modificado por outro operador. Atualize e tente novamente."},409);
    }
    try {
      await ledger.update(movement.id,{status:"applied",updated_at:new Date().toISOString()});
    }catch(e) {
      console.error("catalog_stock_ledger_pending",e);
      return json({error:"O saldo foi atualizado, mas o histórico precisa ser conferido. Não repita a operação.",requires_reconciliation:true,stock_updated:true},503);
    }
    return json({ok:true,balance:balance.after,delta:balance.delta,movement_id:movement.id});
  }catch(e) {
    if(e instanceof StockError)return json({error:e.message},e.status);
    console.error("manageCatalogStock failed",e);
    return json({error:"Falha ao movimentar estoque. Atualize antes de tentar novamente."},500);
  }
}

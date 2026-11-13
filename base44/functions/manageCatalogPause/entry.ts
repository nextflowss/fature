import { createClientFromRequest } from "npm:@base44/sdk@0.8.59";

const json=(data,status=200)=>Response.json(data,{status});
const rows=v=>Array.isArray(v)?v:(v?.items||[]);
export function getPausePatch(kind,action,now=Date.now()) {
  if(!["category","product","complement","option"].includes(kind)||!["resume","1h","3h","indefinite"].includes(action)) throw new Error("Ação de pausa inválida.");
  const flag=kind==="product"?"available":"active";
  if(action==="resume")return {[flag]:true,paused_until:"1970-01-01T00:00:00.000Z"};
  if(action==="indefinite")return {[flag]:false,paused_until:"1970-01-01T00:00:00.000Z"};
  return {[flag]:true,paused_until:new Date(now+(action==="1h"?1:3)*3600000).toISOString()};
}
export default async function(req:Request):Promise<Response> {
  if(req.method!=="POST")return json({error:"Método não permitido."},405);
  try {
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return json({error:"Entre na conta."},401);
    // Only the actual company owner (or superadmin) may manage catalog availability.
    // Staff POS permissions are not sufficient to change the public catalog.
    const isAdmin=user.role==="admin";
    const raw=await req.text();
    if(raw.length>3500)return json({error:"Solicitação muito grande."},413);
    let body;
    try{body=JSON.parse(raw);}catch{return json({error:"Formato inválido."},400);}
    const org=String(body.organization_id||"").trim(),kind=String(body.kind||""),action=String(body.action||""),
      id=String(body.id||""),optionId=String(body.option_id||""),expected=String(body.expected_updated_date||"");
    if(!org||org.length>120||!id||id.length>100||!expected||!["category","product","complement","option"].includes(kind)||!["resume","1h","3h","indefinite"].includes(action))
      return json({error:"Parâmetros inválidos."},400);
    if(!isAdmin){
     const members=rows(await base44.asServiceRole.entities.TenantMembership.filter({
      organization_id:org,user_email:String(user.email||"").trim().toLowerCase(),access_role:"owner",active:true
     },{limit:2}));
     if(members.length!==1)return json({error:"Somente o proprietário pode alterar a disponibilidade do catálogo."},403);
    }
    const entity=kind==="category"?base44.asServiceRole.entities.ProductCategory:kind==="product"?base44.asServiceRole.entities.Product:base44.asServiceRole.entities.ComplementGroup;
    const record=rows(await entity.filter({organization_id:org,id},{limit:1}))[0];
    if(!record)return json({error:"Registro não localizado nesta empresa."},404);
    if(record.updated_date!==expected)return json({error:"Registro atualizado por outra pessoa. Recarregue."},409);
    const patch=getPausePatch(kind,action);
    let next;
    if(kind==="option"){
      const options=Array.isArray(record.options)?record.options:[];
      if(!optionId||optionId.length>100||!options.some(o=>o.id===optionId))return json({error:"Complemento não localizado."},404);
      next={options:options.map(o=>o.id===optionId?{...o,...patch}:o)};
    }else next=patch;
    const changed=await entity.updateMany({organization_id:org,id,updated_date:expected},{$set:next});
    if(changed.updated!==1)return json({error:"Alteração simultânea. Recarregue e tente novamente."},409);
    return json({ok:true,kind,action,id,option_id:optionId||null});
  }catch(e){console.error("manageCatalogPause_failed",e);return json({error:"Falha ao atualizar a disponibilidade."},500);}
}

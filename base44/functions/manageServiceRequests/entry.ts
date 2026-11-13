import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const b44=createClientFromRequest(req),user=await b44.auth.me().catch(()=>null);
  if(!user)return fail("Faça login.",401);
  const raw=await req.text();
  if(!raw||raw.length>2000)return fail("Solicitação inválida.",413);
  let body;
  try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
  const org=String(body.organization_id||"").trim().slice(0,120);
  if(!org)return fail("Empresa inválida.");
  if(user.role!=="admin"){
   const owner=rows(await b44.asServiceRole.entities.TenantMembership.filter({
    organization_id:org,user_email:String(user.email||"").toLowerCase(),access_role:"owner",active:true
   },{limit:2}));
   if(owner.length!==1)return fail("Somente o responsável pode consultar os agendamentos.",403);
  }
  const svc=b44.asServiceRole.entities;
  if(body.action==="list"){
   const result=rows(await svc.ServiceRequest.filter({organization_id:org},{sort:"-created_date",limit:200}));
   const summary=result.map(r=>({
    id:r.id,status:r.status,service_name:r.service_name,customer_name:r.customer_name,
    customer_phone:r.customer_phone,requested_date:r.requested_date,requested_time:r.requested_time,
    price_quoted:r.price_quoted,notes:r.notes,updated_date:r.updated_date
   }));
   return Response.json({ok:true,requests:summary});
  }
  if(body.action!=="update"||!["confirmed","declined","completed","cancelled"].includes(body.status))
   return fail("Ação inválida.");
  const id=String(body.id||"").trim().slice(0,120);
  const expected=String(body.expected_updated_date||"").trim().slice(0,120);
  if(!id||!expected)return fail("Agendamento e versão obrigatórios.");
  const list=rows(await svc.ServiceRequest.filter({organization_id:org,id},{limit:2}));
  if(list.length!==1)return fail("Solicitação não encontrada.",404);
  const current=list[0];
  if(current.updated_date!==expected)return fail("A solicitação mudou. Atualize a lista.",409);
  if(["declined","cancelled","completed"].includes(current.status))return fail("Esta solicitação já está encerrada.",409);
  const changed=await svc.ServiceRequest.updateMany({
   id,organization_id:org,updated_date:expected
  },{$set:{status:body.status,reviewed_by:String(user.email||"").slice(0,150),reviewed_at:new Date().toISOString()}});
  if(changed.updated!==1)return fail("Solicitação alterada em outra sessão.",409);
  return Response.json({ok:true,status:body.status});
 }catch(e){
  console.warn("manage_service_requests_failed",e?.name||"unknown");
  return fail("Não foi possível atualizar os agendamentos.",503);
 }
}

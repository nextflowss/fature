import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {normalizeOpeningHours,checkTimeZone,isWithinOpeningHours} from "./openingHoursModel.mjs";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const b44=createClientFromRequest(req);
  const user=await b44.auth.me().catch(()=>null);
  if(!user)return fail("Faça login.",401);
  const raw=await req.text();
  if(!raw||raw.length>13000)return fail("Configuração muito grande.",413);
  let body;
  try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
  const org=String(body.organization_id||"").trim().slice(0,120);
  const expected=String(body.expected_updated_date||"").trim().slice(0,120);
  if(!org||!expected)return fail("Empresa e versão são obrigatórias.");
  if(user.role!=="admin"){
   const owners=rows(await b44.asServiceRole.entities.TenantMembership.filter({
    organization_id:org,user_email:String(user.email||"").toLowerCase(),access_role:"owner",active:true
   },{limit:2}));
   if(owners.length!==1)return fail("Somente o proprietário pode alterar o horário.",403);
  }
  if(typeof body.enforce_opening_hours!=="boolean")return fail("Selecione se o horário deve limitar os pedidos.");
  const zone=checkTimeZone(body.business_timezone);
  const hours=normalizeOpeningHours(body.opening_hours);
  if(body.enforce_opening_hours&&!hours.some(x=>x.enabled&&x.periods.length))
   return fail("Escolha pelo menos um horário de funcionamento antes de ativar a regra.");
  const profiles=rows(await b44.asServiceRole.entities.StoreProfile.filter({organization_id:org},{limit:2}));
  if(profiles.length!==1)return fail("Cadastro de empresa não encontrado ou duplicado.",409);
  const old=profiles[0];
  if(old.updated_date!==expected)return fail("Outra pessoa atualizou a empresa. Recarregue para evitar sobrescrever.",409);
  const changed=await b44.asServiceRole.entities.StoreProfile.updateMany(
   {id:old.id,organization_id:org,updated_date:expected},
   {$set:{opening_hours:hours,business_timezone:zone,enforce_opening_hours:body.enforce_opening_hours}}
  );
  if(changed?.updated!==1)return fail("Configuração alterada em outra sessão. Atualize a tela.",409);
  const newState={...old,opening_hours:hours,business_timezone:zone,enforce_opening_hours:body.enforce_opening_hours};
  return Response.json({ok:true,scheduleEnabled:body.enforce_opening_hours,acceptingNow:isWithinOpeningHours(newState)});
 }catch(e){
  const error=String(e?.message||"");
  if(/horário|turno|dias|Fuso|semana|cadastre/i.test(error))return fail(error);
  console.warn("manage_store_schedule_failed",e?.name||"unknown");
  return fail("Não foi possível salvar os horários.",503);
 }
}

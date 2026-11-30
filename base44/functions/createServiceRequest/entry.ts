import {hasActivePublicTenant} from "./publicTenantGuard.mjs";
import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {requestedTimeAllowed} from "./serviceSchedule.mjs";
const rows=x=>Array.isArray(x)?x:Array.isArray(x?.items)?x.items:[];
const fail=(error,status=400)=>Response.json({ok:false,error},{status});
const clean=(v,n=200)=>String(v??"").trim().slice(0,n);
const digits=v=>String(v||"").replace(/\D/g,"");
const dateValid=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const stamp=Date.parse(v+"T12:00:00Z");return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===v;};
const slugOk=s=>/^[a-z0-9][a-z0-9-]{2,59}$/.test(s);
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const raw=await req.text();
  if(!raw||raw.length>6000)return fail("Solicitação inválida.",413);
  let b:any;
  try{b=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
  if(!b||typeof b!=="object"||Array.isArray(b))return fail("Formato inválido.");
  if(b.website)return fail("Solicitação inválida."); // honeypot
  const slug=clean(b.slug,80).toLowerCase();
  const serviceId=clean(b.service_product_id,100);
  const name=clean(b.customer_name,150),phone=digits(b.customer_phone);
  const date=clean(b.requested_date,10),time=clean(b.requested_time,5);
  const notes=clean(b.notes,500),requestId=clean(b.client_request_id,100);
  if(!slugOk(slug)||!serviceId)return fail("Serviço ou loja inválidos.");
  if(name.length<2||phone.length<10||phone.length>15)return fail("Informe nome e telefone com DDD.");
  if(!dateValid(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))return fail("Escolha uma data e um horário válidos.");
  if(!/^[a-zA-Z0-9-]{16,100}$/.test(requestId))return fail("Identificador de solicitação inválido.");
  const b44=createClientFromRequest(req),svc=b44.asServiceRole.entities;
  const profiles=rows(await svc.StoreProfile.filter({public_slug:slug},{limit:2}));
  const legacy=profiles.length?[]:rows(await svc.StoreProfile.filter({slug},{limit:2}));
  const matches=profiles.length?profiles:legacy;
  if(matches.length!==1)return fail("Loja não encontrada.",404);
  const store=matches[0];
  if(store.business_vertical!=="services"||store.service_booking_enabled!==true||store.is_open===false||store.online_closure_mode==="all")
   return fail("Esta empresa não está recebendo solicitações de agendamento.",409);
  const org=store.organization_id;
  if(!await hasActivePublicTenant(svc,org))return fail("Loja indisponível.",404);
  const exists=rows(await svc.ServiceRequest.filter({organization_id:org,client_request_id:requestId},{limit:2}));
  if(exists.length){
   const old=exists[0];
   if(old.service_product_id!==serviceId||old.customer_name!==name||old.customer_phone!==phone||
      old.requested_date!==date||old.requested_time!==time||String(old.notes||"")!==notes)
    return fail("Esta tentativa já foi usada para outra solicitação. Recomece.",409);
   return Response.json({ok:true,request_id:old.id,duplicated:true,status:old.status});
  }
  // Validate a bounded future window in the store's local calendar.
  const zone=String(store.business_timezone||"America/Fortaleza");
  const safeZone=["America/Fortaleza","America/Sao_Paulo","America/Manaus","America/Belem","America/Cuiaba","America/Rio_Branco"].includes(zone)?zone:"America/Fortaleza";
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:safeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  const today=parts.year+"-"+parts.month+"-"+parts.day;
  const appointmentTime=date+"T"+time;
  const nowLocal=today+"T"+parts.hour+":"+parts.minute;
  const maxLocal=new Date(Date.now()+90*24*3600*1000).toISOString().slice(0,10);
  if(date<today||date>maxLocal||appointmentTime<=nowLocal)
   return fail("Escolha um horário futuro, em até 90 dias.",409);
  if(!requestedTimeAllowed(store,date,time))return fail("Este horário está fora do expediente cadastrado.",409);
  const products=rows(await svc.Product.filter({organization_id:org,id:serviceId},{limit:2}));
  const p=products[0];
  if(products.length!==1||p.active===false||p.available===false||p.item_kind!=="service"||
     (p.paused_until&&Date.parse(p.paused_until)>Date.now()))
   return fail("Este serviço não está disponível.",409);
  if(!Number.isFinite(Number(p.price))||Number(p.price)<0||Number(p.price)>100000)return fail("Preço do serviço não configurado.",409);
  const duration=Number(p.service_duration_minutes||30);
  if(!Number.isInteger(duration)||duration<10||duration>480)return fail("Duração inválida.",409);
  const created=await svc.ServiceRequest.create({
   organization_id:org,store_slug:slug,service_product_id:p.id,service_name:clean(p.name,180),
   customer_name:name,customer_phone:phone,requested_date:date,requested_time:time,
   duration_minutes:duration,price_quoted:Number(p.price),notes,status:"pending",
   client_request_id:requestId,created_source:"online"
  });
  return Response.json({ok:true,request_id:created.id,status:"pending",confirmed:false,service_name:p.name});
 }catch(e){
  console.warn("service_request_failed",e?.name||"unknown");
  return fail("Não foi possível receber a solicitação agora.",503);
 }
}

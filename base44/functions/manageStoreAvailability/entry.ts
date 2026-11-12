import { createClientFromRequest } from "npm:@base44/sdk@0.8.59";

const rows=result=>Array.isArray(result)?result:(Array.isArray(result?.items)?result.items:[]);
const fail=(message,status=400)=>Response.json({ok:false,error:message},{status});
const RESET_DATE="1970-01-01T00:00:00.000Z";
const modes=new Set(["delivery","all"]);
export default async function(req:Request):Promise<Response>{
  if(req.method!=="POST")return fail("Método não permitido.",405);
  try {
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return fail("Faça login.",401);
    const raw=await req.text();
    if(!raw||raw.length>3500)return fail("Solicitação inválida.",413);
    let data;
    try{data=JSON.parse(raw);}catch{return fail("Formato inválido.",400);}
    const org=String(data.organization_id||"").trim();
    const action=String(data.action||"");
    const expected=String(data.expected_updated_date||"");
    const reason=String(data.reason||"").trim().slice(0,180);
    if(!org||org.length>120||!expected||!["close_delivery","close_all","reopen","schedule","cancel_schedule"].includes(action))
      return fail("Parâmetros incompletos ou inválidos.");
    if(user.role!=="admin"){
      const email=String(user.email||"").trim().toLowerCase();
      if(!email)return fail("Usuário sem e-mail verificado.",403);
      const membership=await base44.asServiceRole.entities.TenantMembership.filter({
        organization_id:org,user_email:email,access_role:"owner",active:true,
      },{limit:2});
      if(!(Array.isArray(membership)?membership:membership?.items||[]).length)
        return fail("Apenas o proprietário da empresa ou administrador pode alterar o funcionamento.",403);
    }
    const entity=base44.asServiceRole.entities.StoreProfile;
    const existing=rows(await entity.filter({organization_id:org},{limit:2}));
    if(existing.length!==1)return fail("Selecione uma loja com perfil válido nesta empresa.",404);
    const profile=existing[0];
    if(profile.updated_date!==expected)return fail("As configurações mudaram por outra sessão. Atualize o painel.",409);
    const now=new Date().toISOString();
    let patch={closure_updated_at:now,closure_updated_by:String(user.email||user.id||"admin").slice(0,180)};
    if(action==="close_delivery"||action==="close_all"){
      patch={
        ...patch,online_closure_mode:action==="close_delivery"?"delivery":"all",
        scheduled_closure_at:RESET_DATE,scheduled_closure_mode:"",
        closure_reason:reason||"Fechamento manual",
      };
    } else if(action==="reopen"){
      patch={
        ...patch,is_open:true,online_closure_mode:"open",scheduled_closure_at:RESET_DATE,
        scheduled_closure_mode:"",closure_reason:"",
      };
    } else if(action==="schedule"){
      const when=Date.parse(String(data.scheduled_closure_at||""));
      const mode=String(data.scheduled_closure_mode||"");
      if(!modes.has(mode)||!Number.isFinite(when)||when<Date.now()+30000||when>Date.now()+366*24*3600000)
        return fail("Escolha a modalidade e um horário futuro válido (até um ano).");
      patch={
        ...patch,scheduled_closure_at:new Date(when).toISOString(),
        scheduled_closure_mode:mode,
        closure_reason:reason||"Fechamento agendado",
      };
    }else if(action==="cancel_schedule"){
      patch={
        ...patch,scheduled_closure_at:RESET_DATE,scheduled_closure_mode:"",
      };
    }
    const result=await entity.updateMany(
      {id:profile.id,organization_id:org,updated_date:expected},
      {$set:patch}
    );
    if(result.updated!==1)return fail("Outra sessão alterou a loja. Atualize e tente novamente.",409);
    return Response.json({ok:true,action,updated:patch});
  } catch (error){
    console.error("manageStoreAvailability_failed",error);
    return fail("Não foi possível atualizar o funcionamento da loja.",500);
  }
}

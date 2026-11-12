import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {STAFF_ROLES,PERMISSION_KEYS,normalizeStaffPermissions} from "./teamPermissions.mjs";

const rows=r=>Array.isArray(r)?r:Array.isArray(r?.items)?r.items:[];
const reply=(body,status=200)=>Response.json(body,{status});
const fail=(error,status=400)=>reply({ok:false,error},status);
const mail=s=>String(s??"").trim().toLowerCase();
const goodEmail=s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)&&s.length<=254;
const safe=s=>String(s||"").trim().slice(0,160);
const pub=m=>({
  id:m.id,email:m.user_email,name:m.display_name||"",
  access_role:m.access_role,staff_role:m.staff_role||"",
  active:m.active===true,status:m.invitation_status||"",
  updated_date:m.updated_date,
  ...Object.fromEntries(PERMISSION_KEYS.map(k=>[k,m[k]===true])),
});
export default async function(req:Request):Promise<Response>{
  if(req.method!=="POST")return fail("Método não permitido.",405);
  try{
    const base44=createClientFromRequest(req);
    const user=await base44.auth.me().catch(()=>null);
    if(!user)return fail("Faça login antes de gerenciar usuários.",401);
    const raw=await req.text();
    if(!raw||raw.length>8000)return fail("Solicitação inválida.",413);
    let b:any;
    try{b=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
    const action=String(b.action||""),org=safe(b.organization_id),actor=mail(user.email);
    if(!org||!["list","invite","update","resend"].includes(action))return fail("Operação inválida.");
    const entity=base44.asServiceRole.entities.TenantMembership;
    if(user.role!=="admin"){
      const owner=rows(await entity.filter({organization_id:org,user_email:actor,access_role:"owner",active:true},{limit:2}));
      if(owner.length!==1)return fail("Apenas o proprietário desta empresa pode gerenciar a equipe.",403);
    }
    if(action==="list"){
      const team=rows(await entity.filter({organization_id:org},{limit:300}))
        .filter(m=>["owner","staff"].includes(m.access_role))
        .map(pub).sort((a,b)=>(a.access_role==="owner"?0:1)-(b.access_role==="owner"?0:1)||a.email.localeCompare(b.email));
      return reply({ok:true,team});
    }
    if(action==="invite"){
      const email=mail(b.email),name=safe(b.name);
      const role=String(b.staff_role||"");
      if(!goodEmail(email)||!STAFF_ROLES.includes(role)||name.length>100)return fail("Informe e-mail, nome e função válidos.");
      if(email===actor)return fail("Use outra conta para cadastrar um colaborador.",409);
      const other=rows(await entity.filter({user_email:email,active:true},{limit:50}));
      if(other.some(m=>m.organization_id!==org))return fail("Este e-mail já está vinculado a outra empresa. Utilize uma conta diferente.",409);
      const same=rows(await entity.filter({organization_id:org,user_email:email},{limit:3}));
      if(same.some(m=>m.active===true))return fail("Colaborador já cadastrado. Edite as permissões.",409);
      if(same.length>1)return fail("Cadastros duplicados deste e-mail. Solicite correção pelo suporte.",409);
      const perms=normalizeStaffPermissions(b.permissions||{},role);
      // Only app role "user" is eligible: never grant global "admin" from tenant management.
      try{await base44.users.inviteUser(email,"user");}
      catch(err:any){
        console.warn("tenant_invitation_failed",err?.status||"unknown");
        return fail("A plataforma não autorizou o envio do convite. Peça ao administrador do Next Delivery para enviá-lo.",403);
      }
      const fields={
        organization_id:org,user_email:email,display_name:name,
        access_role:"staff",staff_role:role,active:true,invitation_status:"sent",
        invited_by_email:actor,last_permission_change_at:new Date().toISOString(),
        ...perms,
      };
      if(same.length===1){
        if(same[0].access_role!=="staff")return fail("Este vínculo não pode ser alterado por convite.",403);
        const updated=await entity.updateMany(
          {id:same[0].id,organization_id:org,active:false,updated_date:same[0].updated_date},
          {$set:fields}
        );
        if(updated.updated!==1)return fail("O cadastro mudou. Atualize os usuários e tente novamente.",409);
        return reply({ok:true,updated:true,email});
      }
      await entity.create(fields);
      return reply({ok:true,created:true,email});
    }
    const memberId=safe(b.id);
    if(!memberId)return fail("Usuário não informado.");
    const found=rows(await entity.filter({id:memberId,organization_id:org},{limit:2}));
    if(found.length!==1)return fail("Usuário não encontrado nesta empresa.",404);
    const member=found[0];
    if(member.access_role!=="staff")return fail("Proprietários e usuários do suporte não podem ser alterados nesta tela.",403);
    if(action==="resend"){
      if(!member.active)return fail("Ative este colaborador antes de reenviar convite.",409);
      try{await base44.users.inviteUser(mail(member.user_email),"user");}
      catch{return fail("Não foi possível reenviar o convite.",403);}
      await entity.updateMany({id:member.id,organization_id:org,updated_date:member.updated_date},{$set:{invitation_status:"sent"}});
      return reply({ok:true,email:member.user_email});
    }
    const expected=String(b.expected_updated_date||"");
    if(!expected||expected!==member.updated_date)return fail("Outro administrador atualizou este usuário. Recarregue.",409);
    const name=safe(b.name);
    if(name.length>100)return fail("Nome muito longo.");
    const role=String(b.staff_role||"");
    if(!STAFF_ROLES.includes(role)||typeof b.active!=="boolean")return fail("Função ou situação inválida.");
    // Role changes must not retain unexpected higher privileges from a prior role.
    const permissions=normalizeStaffPermissions(b.permissions||{},role);
    const result=await entity.updateMany(
      {id:member.id,organization_id:org,access_role:"staff",updated_date:expected},
      {$set:{display_name:name,staff_role:role,active:b.active,
        last_permission_change_at:new Date().toISOString(),...permissions}}
    );
    if(result.updated!==1)return fail("Conflito: o usuário foi atualizado em outra sessão.",409);
    return reply({ok:true,updated:true,active:b.active});
  }catch(err){
    console.error("manage_tenant_users_failed",err);
    return fail("Não foi possível processar a solicitação de usuários.",500);
  }
}

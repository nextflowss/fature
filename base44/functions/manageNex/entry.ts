import {agentAllowed} from "./faturePlanPolicy.mjs";
import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {nexSettings,nexParseInstruction,NEX_DEFAULTS} from "./nexModel.mjs";
import {items,ownerAuthorized} from "./tenantAuth.mjs";

const fail=(error,status=400)=>Response.json({ok:false,error},{status});
const trimmed=(value,max=700)=>String(value??"").trim().slice(0,max);
const pubProfile=p=>p?{
 id:p.id,updated_date:p.updated_date,display_name:p.display_name,tone:p.tone,
 use_emojis:p.use_emojis,short_replies:p.short_replies,greeting:p.greeting||"",
 whatsapp_phone:p.whatsapp_phone||"",whatsapp_status:p.whatsapp_status||"not_connected",
 setup_completed:p.setup_completed===true,revision:Number(p.revision||1),
 rules:(Array.isArray(p.rules)?p.rules:[]).map(rule=>({
  id:rule.id,text:rule.text,active:rule.active!==false,created_at:rule.created_at,created_by_email:rule.created_by_email
 }))
}:null;
const once=async (entity,org)=> {
 const result=items(await entity.filter({organization_id:org},{limit:3}));
 if(result.length>1)throw new Error("Há configurações duplicadas para esta empresa. Solicite correção ao suporte.");
 return result[0]||null;
};
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const base44=createClientFromRequest(req);
  const user=await base44.auth.me().catch(()=>null);
  if(!user)return fail("Faça login para administrar o Nex.",401);
  const raw=await req.text();
  if(!raw||raw.length>10000)return fail("Solicitação inválida.",413);
  let body:any;
  try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
  const organization=trimmed(body?.organization_id,120);
  const action=trimmed(body?.action,40);
  const actor=String(user.email||"").trim().toLowerCase();
  if(!organization||!["state","save_profile","admin_message","confirm","reject","disable_rule","set_followup"].includes(action))return fail("Ação inválida.");
  if(!(await ownerAuthorized(base44,user,organization)))return fail("Somente o proprietário desta empresa pode ensinar e configurar o Nex.",403);
  const svc=base44.asServiceRole.entities;
  if(!await agentAllowed(svc,organization))return fail("Agente de vendas não contratado para esta competência.",403);
  const profile=await once(svc.NexProfile,organization);
  if(action==="state"){
    const messages=items(await svc.NexAdminMessage.filter(
      {organization_id:organization,actor_email:actor}, {sort:"-created_date",limit:50}
    )).sort((a,b)=>String(a.created_date).localeCompare(String(b.created_date))).slice(-40);
    const proposals=items(await svc.NexProposal.filter(
      {organization_id:organization,actor_email:actor,state:"pending"},{sort:"-created_date",limit:20}
    )).filter(p=>Date.parse(p.expires_at)>Date.now());
    return Response.json({ok:true,profile:pubProfile(profile),defaults:NEX_DEFAULTS,messages:messages.map(m=>({
      id:m.id,role:m.role,text:m.text,proposal_id:m.proposal_id||"",created_date:m.created_date
    })),pending:proposals.length?proposals[0]:null,whatsapp_integration_ready:false});
  }
  if(action==="save_profile"){
    const values=nexSettings(body.profile);
    if(profile){
      if(String(body.expected_updated_date||"")!==profile.updated_date)return fail("O Nex foi alterado em outra sessão. Atualize e tente novamente.",409);
      const update=await svc.NexProfile.updateMany(
        {id:profile.id,organization_id:organization,updated_date:profile.updated_date},
        {$set:{...values,setup_completed:true,updated_by_email:actor,revision:Number(profile.revision||1)+1}}
      );
      if(update.updated!==1)return fail("O Nex foi atualizado por outra sessão. Atualize.",409);
      return Response.json({ok:true,saved:true});
    }
    const created=await svc.NexProfile.create({
      organization_id:organization,...values,whatsapp_status:"not_connected",setup_completed:true,
      updated_by_email:actor,revision:1,rules:[]
    });
    return Response.json({ok:true,saved:true,id:created.id});
  }
  if(action==="set_followup"){
    if(!profile?.setup_completed)return fail("Configure a identidade antes de ativar os lembretes.",409);
    if(String(body.expected_updated_date||"")!==String(profile.updated_date||""))
      return fail("A configuração mudou. Atualize e tente novamente.",409);
    if(typeof body.enabled!=="boolean")return fail("Informe se deseja ativar ou pausar o lembrete.");
    const enabled=body.enabled===true;
    const current=Array.isArray(profile.rules)?profile.rules:[];
    const id="nex_link_followup";
    const text="Quando o cliente abrir o cardápio ou começar a montar o carrinho e ficar sem responder, oferecer ajuda uma única vez depois de 5 minutos; antes conferir os pedidos reais do número na loja para não incomodar quem já comprou. Respeitar o horário, opt-out e não alterar pedidos.";
    const existed=current.some(r=>r.id===id);
    const rules=existed?current.map(r=>r.id===id?{...r,text,active:enabled,updated_by_email:actor,updated_at:new Date().toISOString()}:r):
      [...current,{id,text,active:enabled,created_by_email:actor,created_at:new Date().toISOString()}];
    const result=await svc.NexProfile.updateMany(
      {id:profile.id,organization_id:organization,updated_date:profile.updated_date},
      {$set:{rules,revision:Number(profile.revision||1)+1,updated_by_email:actor}}
    );
    if(result?.updated!==1)return fail("Esta configuração foi alterada em outra sessão.",409);
    return Response.json({ok:true,followup_enabled:enabled});
  }
  if(!profile?.setup_completed)return fail("Configure o nome e o estilo do Nex antes de usar o chat.",409);
  if(action==="admin_message"){
    const message=trimmed(body.message,701);
    if(message.length<3||message.length>700)return fail("Mensagem deve ter entre 3 e 700 caracteres.");
    const requestId=trimmed(body.request_id,120);
    if(!/^[a-zA-Z0-9_-]{8,120}$/.test(requestId))return fail("Identificador da conversa inválido.");
    const prev=items(await svc.NexProposal.filter({organization_id:organization,actor_email:actor,request_id:requestId},{limit:2}));
    if(prev.length)return Response.json({ok:true,proposal:prev[0],reused:true});
    const priorReply=items(await svc.NexAdminMessage.filter({organization_id:organization,actor_email:actor,request_id:requestId,role:"nex"},{limit:2}));
    if(priorReply.length)return Response.json({ok:true,reply:priorReply[0].text,reused:true});
    const normal=message.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const isInquiry=(/\?\s*$/.test(message)||/^(oi|ola|bom dia|boa tarde|boa noite)( nex)?[.!]?$/i.test(normal))&&
      !/\b(aprenda|lembre|mude|troque|altere|ensine|de agora em diante)\b/i.test(normal);
    if(isInquiry){
      const active=(Array.isArray(profile.rules)?profile.rules:[]).filter(rule=>rule.active!==false);
      const answer=/\b(seu nome|como se chama|quem e voce)\b/.test(normal)?
        "Eu sou "+profile.display_name+", seu assistente virtual. Meu jeito de conversar está configurado como "+profile.tone+".":
        /\b(regras|aprendeu|memoria|orientacoes)\b/.test(normal)?
        "Tenho "+active.length+" orientação(ões) permanente(s) desta empresa. Você pode ver e desativar cada uma ao lado.":
        /\b(whatsapp|conectado)\b/.test(normal)?
        "A personalização já funciona, mas o WhatsApp ainda não está conectado a uma instância autorizada nesta implantação.":
        "Oi! Eu sou "+profile.display_name+", assistente virtual da sua empresa. Pode me ensinar uma orientação; antes de salvá-la, vou pedir sua confirmação.";
      await svc.NexAdminMessage.create({organization_id:organization,actor_email:actor,role:"admin",text:message,request_id:requestId});
      await svc.NexAdminMessage.create({organization_id:organization,actor_email:actor,role:"nex",text:answer,request_id:requestId});
      return Response.json({ok:true,reply:answer,proposal:null});
    }
    const pendingList=items(await svc.NexProposal.filter({organization_id:organization,actor_email:actor,state:"pending"},{limit:30}));
    if(pendingList.some(p=>Date.parse(p.expires_at)>Date.now()))return fail("Confirme ou cancele a orientação anterior antes de ensinar outra.",409);
    const parsed=nexParseInstruction(message);
    const ruleCount=(Array.isArray(profile.rules)?profile.rules:[]).filter(rule=>rule.active!==false).length;
    if(parsed.rule && ruleCount>=60)return fail("Memória cheia. Desative orientações antigas antes de ensinar novas regras.",409);
    const created=await svc.NexProposal.create({
      organization_id:organization,actor_email:actor,original_message:message,
      suggested_name:parsed.updates.display_name||"",
      suggested_tone:parsed.updates.tone||"",
      ...(typeof parsed.updates.use_emojis==="boolean"?{suggested_emojis:parsed.updates.use_emojis}:{}),
      ...(typeof parsed.updates.short_replies==="boolean"?{suggested_concise:parsed.updates.short_replies}:{}),
      new_rule_text:parsed.rule,
      state:"pending",profile_revision:Number(profile.revision||1),
      expires_at:new Date(Date.now()+24*60*60*1000).toISOString(),request_id:requestId
    });
    const updates=[
      parsed.updates.display_name?"Nome: "+parsed.updates.display_name:"",
      parsed.updates.tone?"Estilo: "+({natural:"Natural",professional:"Profissional",casual:"Descontraído"}[parsed.updates.tone]||parsed.updates.tone):"",
      typeof parsed.updates.use_emojis==="boolean"?"Emojis: "+(parsed.updates.use_emojis?"permitidos":"desativados"):"",
      typeof parsed.updates.short_replies==="boolean"?"Respostas: "+(parsed.updates.short_replies?"curtas":"detalhadas"):"",
      parsed.rule?"Orientação permanente: "+parsed.rule:""
    ].filter(Boolean);
    const reply="Entendi! Vou "+(updates.length?"propor estas alterações:\n• "+updates.join("\n• "):"revisar essa orientação.")+
      "\n\nConfirme para salvar na memória da empresa. Nenhuma mudança foi aplicada ainda.";
    try{
      await svc.NexAdminMessage.create({organization_id:organization,actor_email:actor,role:"admin",text:message,proposal_id:created.id,request_id:requestId});
      await svc.NexAdminMessage.create({organization_id:organization,actor_email:actor,role:"nex",text:reply,proposal_id:created.id,request_id:requestId});
    }catch(e){console.error("nex_chat_history_failed",e);}
    return Response.json({ok:true,proposal:created,reply});
  }
  if(action==="confirm"||action==="reject"){
    const proposalId=trimmed(body.proposal_id,120);
    if(!proposalId)return fail("Confirmação inválida.");
    const list=items(await svc.NexProposal.filter({id:proposalId,organization_id:organization,actor_email:actor},{limit:2}));
    if(list.length!==1)return fail("Esta proposta não pertence ao seu usuário ou empresa.",404);
    const proposal=list[0];
    if(proposal.state==="confirmed"&&action==="confirm")return Response.json({ok:true,already_confirmed:true});
    if(proposal.state==="rejected"&&action==="reject")return Response.json({ok:true,already_rejected:true});
    if(proposal.state!=="pending")return fail("Esta orientação já foi resolvida.",409);
    if(Date.parse(proposal.expires_at)<=Date.now())return fail("A confirmação expirou. Envie novamente sua orientação.",409);
    if(action==="confirm"){
      const existingRules=Array.isArray(profile.rules)?profile.rules:[];
      if(!existingRules.some(rule=>rule.id===proposal.id)){
        if(Number(profile.revision||1)!==Number(proposal.profile_revision))
          return fail("As configurações mudaram. Reenvie a orientação para evitar sobrescrever alterações.",409);
        const update:any={
          revision:Number(profile.revision||1)+1,updated_by_email:actor
        };
        if(proposal.suggested_name)update.display_name=proposal.suggested_name;
        if(proposal.suggested_tone)update.tone=proposal.suggested_tone;
        if(typeof proposal.suggested_emojis==="boolean")update.use_emojis=proposal.suggested_emojis;
        if(typeof proposal.suggested_concise==="boolean")update.short_replies=proposal.suggested_concise;
        if(proposal.new_rule_text){
          update.rules=[...existingRules,{
            id:proposal.id,text:proposal.new_rule_text,active:true,created_by_email:actor,created_at:new Date().toISOString()
          }];
        }
        const changed=await svc.NexProfile.updateMany(
          {id:profile.id,organization_id:organization,updated_date:profile.updated_date},{$set:update}
        );
        if(changed.updated!==1)return fail("Alterações simultâneas. Recarregue antes de confirmar.",409);
      }
    }
    const result=await svc.NexProposal.updateMany(
      {id:proposal.id,organization_id:organization,actor_email:actor,state:"pending",updated_date:proposal.updated_date},
      {$set:{state:action==="confirm"?"confirmed":"rejected",resolved_at:new Date().toISOString(),resolved_by_email:actor}}
    );
    if(result.updated!==1 && action==="reject")return fail("Proposta alterada em outra sessão.",409);
    const msg=action==="confirm"
      ?"Pronto! A orientação foi salva permanentemente na memória desta empresa. Ela será usada nos próximos atendimentos."
      :"Orientação cancelada. Não alterei as configurações.";
    try{await svc.NexAdminMessage.create({organization_id:organization,actor_email:actor,role:"nex",text:msg,proposal_id:proposal.id});}catch{}
    return Response.json({ok:true,confirmed:action==="confirm",message:msg});
  }
  if(action==="disable_rule"){
    const ruleId=trimmed(body.rule_id,120);
    if(!ruleId||String(body.expected_updated_date)!==profile.updated_date)return fail("Atualize a memória antes de alterar orientações.",409);
    const current=Array.isArray(profile.rules)?profile.rules:[];
    if(!current.some(rule=>rule.id===ruleId&&rule.active!==false))return fail("Orientação já está desativada.",409);
    const revised=current.map(rule=>rule.id===ruleId?{...rule,active:false,disabled_by:actor,disabled_at:new Date().toISOString()}:rule);
    const changed=await svc.NexProfile.updateMany(
      {id:profile.id,organization_id:organization,updated_date:profile.updated_date},
      {$set:{rules:revised,revision:Number(profile.revision||1)+1,updated_by_email:actor}}
    );
    if(changed.updated!==1)return fail("Esta memória foi alterada em outra sessão. Atualize.",409);
    return Response.json({ok:true,disabled:true});
  }
  return fail("Ação desconhecida.");
 }catch(error){
   console.error("manage_nex_failed",error);
   return fail("Não foi possível concluir a ação do Nex.",500);
 }
}

// Confirmed profile corrections on the customer's authenticated WhatsApp.
// A phone change requires BOTH the old number and a proof from the new number.
import {canonicalBrazilianPhone,orderPhoneVariants,matchesOrderPhone} from "./orderLookup.mjs";
import {isPlausibleName,checkoutApproval} from "./checkoutConversationPolicy.mjs";
const clean=(v,n=160)=>String(v??"").trim().slice(0,n);
const norm=v=>clean(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
const entries=r=>Array.isArray(r)?r:Array.isArray(r?.items)?r.items:[];
const result=(stage,draft,reply)=>({handled:true,result:{stage,draft,reply,shouldCreate:false}});
const TTL=15*60*1000;
const numberPattern=/^(?:quero )?(?:mudar|alterar|atualizar|trocar|corrigir) (?:meu )?(?:telefone|numero|whatsapp) (?:para|pra) (.+)$/i;
const namePattern=/^(?:quero )?(?:mudar|alterar|atualizar|trocar|corrigir) (?:meu )?nome (?:para|pra) (.+)$/i;
const linkPattern=/^(?:vincular|verificar)\s+(\d{6})$/i;
const isCancel=t=>/^(?:cancelar|nao|nao quero|deixa como esta)$/.test(norm(t));
async function shaCode(org,newPhone,code){
 const digest=await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode("nextdelivery:customer-phone:"+org+":"+newPhone+":"+code));
 return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,"0")).join("");
}
const sameHash=(a,b)=>{
 const x=clean(a,64),y=clean(b,64);
 if(x.length!==64||y.length!==64)return false;
 let diff=0;for(let i=0;i<64;i++)diff|=x.charCodeAt(i)^y.charCodeAt(i);
 return diff===0;
};
async function uniqueOwner(svc,org,phone){
 const variants=orderPhoneVariants(phone);
 const list=entries(await svc.Customer.filter({organization_id:org,phone:{$in:variants}},{limit:40}));
 if(list.length!==1||!matchesOrderPhone(phone,list[0].phone))return null;
 return list[0];
}
async function claimNewPhone(svc,org,phone,code,stage,draft,mode){
 if(mode!=="live")return result(stage,draft,"No teste, a vinculação do telefone não altera nenhum cadastro.");
 const pending=entries(await svc.CustomerPhoneChange.filter({
  organization_id:org,new_phone:phone,status:"awaiting_new"
 },{limit:10})).filter(r=>Date.parse(r.expires_at)>Date.now());
 if(pending.length!==1)return result(stage,draft,
  "Não encontrei uma solicitação válida para este número. Inicie a troca pelo WhatsApp antigo.");
 const ticket=pending[0];
 if(Number(ticket.attempts||0)>=5)return result(stage,draft,
  "O limite de tentativas foi atingido. Solicite um novo código pelo número antigo.");
 const matched=sameHash(ticket.code_hash,await shaCode(org,phone,code));
 if(!matched){
  await svc.CustomerPhoneChange.updateMany({id:ticket.id,organization_id:org,status:"awaiting_new",
   attempts:Number(ticket.attempts||0)},{$set:{attempts:Number(ticket.attempts||0)+1}});
  return result(stage,draft,"Código inválido. Confira o código enviado no número antigo e tente novamente.");
 }
 const customer=await uniqueOwner(svc,org,ticket.old_phone);
 if(!customer||String(customer.id)!==String(ticket.customer_id))
  return result(stage,draft,"Não consegui validar o cadastro antigo. A loja precisa conferir os dados.");
 const conflict=entries(await svc.Customer.filter({
  organization_id:org,phone:{$in:orderPhoneVariants(phone)}
 },{limit:3}));
 if(conflict.length)return result(stage,draft,"Este número já pertence a outro cadastro da loja. Fale com a equipe.");
 // Claim the single-use challenge before updating any customer record.
 const claimed=await svc.CustomerPhoneChange.updateMany({
  id:ticket.id,organization_id:org,status:"awaiting_new",attempts:Number(ticket.attempts||0),
  ...(ticket.updated_date?{updated_date:ticket.updated_date}:{})
 },{$set:{status:"verifying"}});
 if(claimed?.updated!==1)return result(stage,draft,"Este código já foi utilizado ou expirou.");
 const updated=await svc.Customer.updateMany({
  id:customer.id,organization_id:org,phone:customer.phone
 },{$set:{phone}});
 if(updated?.updated!==1)return result(stage,draft,"Não consegui concluir a atualização. Procure a loja.");
 // Address transfer is scoped to the same organization and verified previous number.
 if(svc.CustomerAddress?.updateMany)await svc.CustomerAddress.updateMany({
  organization_id:org,contact_phone:canonicalBrazilianPhone(ticket.old_phone),
  customer_id:customer.id
 },{$set:{contact_phone:phone}});
 await svc.CustomerPhoneChange.updateMany({
  id:ticket.id,organization_id:org,status:"verifying"
 },{$set:{status:"completed",completed_at:new Date().toISOString()}});
 return result(stage,draft,"Novo WhatsApp confirmado e associado ao seu cadastro! 😊");
}
export async function handleCustomerIdentityMessage({svc,organizationId,phone,message,stage,draft,mode="test"}){
 const org=clean(organizationId,120),verified=canonicalBrazilianPhone(phone);
 if(!org||!verified||!svc?.Customer?.filter)return null;
 const spoken=clean(message,260),normalized=norm(spoken),pending=draft?.profile_change_pending;
 const matchLink=normalized.match(linkPattern);
 if(matchLink&&svc.CustomerPhoneChange)return claimNewPhone(svc,org,verified,matchLink[1],stage,draft,mode);
 if(pending){
  const next={...draft,profile_change_pending:null};
  if(isCancel(spoken))return result(stage,next,"Tudo bem, seus dados permanecem como estavam. 😊");
  if(Date.now()-Date.parse(pending.requested_at)>5*60*1000)
   return result(stage,next,"A confirmação expirou. Solicite a atualização novamente.");
  if(!checkoutApproval(spoken))
   return result(stage,draft,"Para atualizar seu cadastro, responda *CONFIRMAR* ou *CANCELAR*.");
  const customer=await uniqueOwner(svc,org,verified);
  if(!customer||String(customer.id)!==String(pending.customer_id))
   return result(stage,next,"O cadastro mudou. Não atualizei seus dados; solicite novamente.");
  if(pending.kind==="name"){
   if(mode!=="live")return result(stage,next,"No teste, a alteração de nome foi simulada. 😊");
   if(norm(customer.name)!==norm(pending.old_name))
    return result(stage,next,"O nome já foi alterado no sistema. Não sobrescrevi o cadastro.");
   const updated=await svc.Customer.updateMany({
    id:customer.id,organization_id:org,phone:customer.phone,
    ...(customer.updated_date?{updated_date:customer.updated_date}:{})
   },{$set:{name:pending.new_name}});
   if(updated?.updated!==1)return result(stage,next,"Não consegui confirmar a mudança. Peça novamente.");
   if(svc.CustomerAddress?.updateMany)await svc.CustomerAddress.updateMany({
    organization_id:org,contact_phone:verified,customer_id:customer.id
   },{$set:{customer_name:pending.new_name}});
   return result(stage,{...next,name:pending.new_name},"Pronto! Seu cadastro agora está em nome de *"+pending.new_name+"*. 😊");
  }
  if(pending.kind==="phone"){
   if(mode!=="live")return result(stage,next,"No teste, a troca de telefone foi simulada. 😊");
   if(!svc.CustomerPhoneChange?.create)return result(stage,next,"A verificação de telefone ainda não está disponível.");
   const conflicts=entries(await svc.Customer.filter({
    organization_id:org,phone:{$in:orderPhoneVariants(pending.new_phone)}
   },{limit:3}));
   if(conflicts.length)return result(stage,next,"O novo número já está associado a outro cliente.");
   const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,"0");
   await svc.CustomerPhoneChange.create({
    organization_id:org,customer_id:customer.id,old_phone:verified,
    new_phone:pending.new_phone,code_hash:await shaCode(org,pending.new_phone,code),
    requested_at:new Date().toISOString(),expires_at:new Date(Date.now()+TTL).toISOString(),
    status:"awaiting_new",attempts:0
   });
   return result(stage,next,"Confirmação recebida! Para vincular o número novo, envie *VINCULAR "+
    code+"* pelo WhatsApp novo em até 15 minutos. 🔐");
  }
  return null;
 }
 const nameChange=normalized.match(namePattern);
 const phoneChange=normalized.match(numberPattern);
 if(!nameChange&&!phoneChange)return null;
 const customer=await uniqueOwner(svc,org,verified);
 if(!customer)return result(stage,draft,
  "Não encontrei um cadastro único neste WhatsApp. A equipe pode ajudar a confirmar sua identidade.");
 if(nameChange){
  const rawName=spoken.slice(spoken.length-nameChange[1].length).trim();
  if(!isPlausibleName(rawName))return result(stage,draft,"Qual nome correto deseja colocar no cadastro?");
  if(norm(customer.name)===norm(rawName))return result(stage,draft,"Seu cadastro já está com esse nome. 😊");
  return result(stage,{...draft,profile_change_pending:{
   kind:"name",customer_id:customer.id,old_name:customer.name,
   new_name:rawName,requested_at:new Date().toISOString()
  }},"Posso atualizar o nome de *"+clean(customer.name,85)+"* para *"+rawName+
   "*? Responda *CONFIRMAR* para autorizar. 😊");
 }
 const requested=canonicalBrazilianPhone(phoneChange[1]);
 if(!requested||requested===verified)return result(stage,draft,
  "Envie um número diferente e válido, com DDD, para solicitar a troca.");
 return result(stage,{...draft,profile_change_pending:{
  kind:"phone",customer_id:customer.id,new_phone:requested,requested_at:new Date().toISOString()
 }},"Você deseja trocar seu WhatsApp cadastrado para *"+requested+
  "*? Responda *CONFIRMAR*. Depois precisaremos verificar o número novo. 🔐");
}

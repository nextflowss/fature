import {tenantOwnerAuthorized} from "./tenantAccess.mjs";
import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {competence,billingQuote,rowsOf,activeTenant,agentMonth,confirmedAgent,validPaymentReference,validAgentReceipt} from "./faturePlanPolicy.mjs";
const json=(body,status=200)=>Response.json(body,{status,headers:{"cache-control":"no-store"}});
const fail=(error,status=400)=>json({ok:false,error},status);
const receiptInconsistent=record=>Boolean(record&&["paid","revoked"].includes(record.state)&&!validAgentReceipt(record));
function monthRange(month){
 const [year,m]=month.split("-").map(Number);
 return {start:new Date(month+"-01T00:00:00-03:00").toISOString(),end:new Date(Date.UTC(year,m,1,3)).toISOString()};
}
async function revenue(svc,org,month){
 const {start,end}=monthRange(month);
 let cents=0;
 for(const [name,entity] of [["native",svc.NativeOrder],["pos",svc.PosSale]]){
  const seen=new Set();
  for(let skip=0;;){
   if(skip>=20000)throw Error("BILLING_LIMIT");
   const result=await entity.filter({organization_id:org,payment_status:"paid",paid_at:{$gte:start,$lt:end}},"-paid_at",200,skip);
   const rows=rowsOf(result);
   for(const row of rows){
    if(!row.id||seen.has(row.id)||row.organization_id!==org||row.payment_status!=="paid"||!row.paid_at||competence(new Date(row.paid_at))!==month||Date.parse(row.paid_at)>Date.now()||row.status==="cancelled")throw Error("BILLING_INCONSISTENT");
    if(name==="pos"&&(row.status!=="completed"||(row.sale_type==="table"&&row.table_status!=="closed")))throw Error("BILLING_INCONSISTENT");
    const amount=Math.round(Number(row.total)*100);
    if(row.total===null||row.total===undefined||row.total===""||!Number.isSafeInteger(amount)||amount<0)throw Error("BILLING_INCONSISTENT");
    seen.add(row.id);cents+=amount;
    if(!Number.isSafeInteger(cents))throw Error("BILLING_LIMIT");
   }
   if(rows.length<200&&!result?.has_more)break;
   if(!rows.length)throw Error("BILLING_INCOMPLETE");
   skip+=rows.length;
  }
 }
 return cents;
}
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const b44=createClientFromRequest(req);
  const user=await b44.auth.me().catch(()=>null);
  if(!user)return fail("Faça login.",401);
  const raw=await req.text();
  if(!raw||raw.length>2000)return fail("Solicitação inválida.");
  const b=JSON.parse(raw),org=String(b.organization_id||"").trim(),action=String(b.action||"");
  if(!/^[a-zA-Z0-9_-]{2,120}$/.test(org)||!["access","statement","request_agent","confirm_agent","revoke_agent"].includes(action))return fail("Empresa ou ação inválida.");
  const svc=b44.asServiceRole.entities;
  const admin=user.role==="admin";
  if(!await tenantOwnerAuthorized(b44,user,org))return fail("Acesso exclusivo do responsável da empresa.",403);
  if(!admin&&["confirm_agent","revoke_agent"].includes(action))return fail("Somente a administração da plataforma pode confirmar ou revogar.",403);
  await activeTenant(svc,org);
  const month=competence();
  let record=await agentMonth(svc,org,month);
  if(action==="access")return json({ok:true,competence:month,agent_active:confirmedAgent(record,month)});
  // Do not infer a receipt or overwrite a malformed historical confirmation.
  if(action!=="revoke_agent"&&receiptInconsistent(record))return fail("Confirmação de pagamento inconsistente. Solicite reconciliação.",409);
  const sales=await revenue(svc,org,month);
  const quote=billingQuote(sales,confirmedAgent(record,month));
  // A request never authorizes the agent and never charges the merchant.
  if(action==="request_agent"){
   if(!quote.eligible)return fail("Agente disponível após ultrapassar R$ 2.000 no mês.",409);
   if(!record)record=await svc.FatureAgentMonth.create({organization_id:org,competence:month,state:"requested",amount_cents:18990,eligible_base_fee_cents:quote.base_fee_cents,requested_at:new Date().toISOString()});
   if(record.state==="revoked")return fail("Solicite nova avaliação ao suporte.",409);
  }
  if(action==="confirm_agent"||action==="revoke_agent"){
   if(!admin)return fail("Somente a administração da plataforma pode confirmar ou revogar.",403);
   if(!record)return fail("Nenhuma solicitação nesta competência.",404);
   if(action==="confirm_agent"){
    if(!quote.eligible)return fail("Faixa gratuita não elegível.",409);
    if(record.state==="paid")return confirmedAgent(record,month)?json({ok:true,already_confirmed:true}):fail("Confirmação de pagamento inconsistente. Solicite reconciliação.",409);
    const reference=typeof b.payment_reference==="string"?b.payment_reference.trim():"";
    if(record.state!=="requested"||!validPaymentReference(reference)||b.payment_confirmed!==true)return fail("Confirme o recebimento real de R$ 189,90 e informe uma referência.");
    const patch={state:"paid",amount_cents:18990,eligible_base_fee_cents:quote.base_fee_cents,payment_reference:reference,confirmed_at:new Date().toISOString(),confirmed_by:String(user.email||"")};
    const changed=await svc.FatureAgentMonth.updateMany({id:record.id,organization_id:org,competence:month,state:"requested",updated_date:record.updated_date},{$set:patch});
    if(changed.updated!==1)return fail("Solicitação alterada. Atualize.",409);
   }else if(record.state==="paid"){
    const changed=await svc.FatureAgentMonth.updateMany({id:record.id,organization_id:org,competence:month,state:"paid",updated_date:record.updated_date},{$set:{state:"revoked"}});
    if(changed.updated!==1)return fail("Solicitação alterada. Atualize.",409);
   }
  }
  // Re-read: duplicated concurrent requests fail closed, never grant twice.
  record=await agentMonth(svc,org,month);
  const active=confirmedAgent(record,month);
  if(receiptInconsistent(record)){
   // Revocation remains available; never invent a confirmed amount in its response.
   if(action==="revoke_agent"&&record.state==="revoked")return json({ok:true,agent_active:false,agent_state:"revoked",reconciliation_required:true});
   return fail("Confirmação de pagamento inconsistente. Solicite reconciliação.",409);
  }
  const paidAddon=Boolean(record&&["paid","revoked"].includes(record.state)&&validAgentReceipt(record));
  const finalQuote=billingQuote(sales,false);
  // Revoking access does not erase an amount already received, nor imply a refund.
  const agentFee=paidAddon?18990:0;
  return json({ok:true,competence:month,...finalQuote,agent_fee_cents:agentFee,total_cents:finalQuote.base_fee_cents+agentFee,agent_active:active,agent_state:record?.state||"none",agent_paid_cents:agentFee,can_confirm:admin,base_payment_automated:false,estimate:true});
 }catch{return fail("Não foi possível confirmar a competência. Nenhuma cobrança ou ativação foi presumida.",503);}
}

import {agentAllowed} from "./faturePlanPolicy.mjs";
import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {items,ownerAuthorized} from "./tenantAuth.mjs";
import {nexGreeting,nexSafePreview} from "./nexModel.mjs";
import {requestOpenAI,hasApiKey,configuredModel,NexOpenAIError} from "./openaiClient.mjs";
import {nexBusinessContext,instructionsForNex} from "./openaiPrompt.mjs";

const fail=(error,status=400,code="")=>Response.json({ok:false,error,...(code?{code}:{})},{status});
const limited=(text,max=1500)=>String(text??"").trim().slice(0,max);
// App-level secret is held ONLY in Base44 server environment, never persisted
// in tenant entities or returned to the frontend.
const key=()=>Deno.env.get("NEXTDELIVERY_OPENAI_API_KEY")||"";
const model=()=>configuredModel(Deno.env.get("NEXTDELIVERY_OPENAI_MODEL"));
export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405);
 try{
  const base44=createClientFromRequest(req);
  const user=await base44.auth.me().catch(()=>null);
  if(!user)return fail("Entre na sua conta para testar o Nex.",401);
  const raw=await req.text();
  if(!raw||raw.length>7000)return fail("Mensagem inválida.",413);
  let body:any;
  try{body=JSON.parse(raw);}catch{return fail("Dados inválidos.");}
  const org=limited(body.organization_id,120);
  const action=limited(body.action,40);
  const actor=String(user.email||"").trim().toLowerCase();
  if(!org||!["history","message","reset","provider_status","provider_test"].includes(action))return fail("Ação inválida.");
  if(!(await ownerAuthorized(base44,user,org)))return fail("Somente o responsável da empresa pode usar o ambiente de teste.",403);
  const svc=base44.asServiceRole.entities;
  if(!await agentAllowed(svc,org))return fail("Agente de vendas não contratado para esta competência.",403);
  if(action==="provider_status")return Response.json({ok:true,provider:"openai",configured:hasApiKey(key()),model:model()});
  if(action==="provider_test"){
    try{
      const response=await requestOpenAI({key:key(),model:model(),instructions:"Responda apenas OK, sem pontuação.",message:"Teste de conexão do Nex IA.",maxOutputTokens:80});
      if(!/^OK[.!]?$/i.test(response.text.trim()))return fail("A OpenAI respondeu, mas não confirmou o teste esperado.",502);
      return Response.json({ok:true,provider:"openai",connected:true,model:response.model});
    }catch(e){
      if(e instanceof NexOpenAIError){
        // Return only the sanitized category. Never expose network exception,
        // response body, API key or the outbound Authorization header.
        console.warn("nex_openai_test_failed",e.code);
        if(e.diagnostic)console.info("nex_openai_transport_category",e.diagnostic);
        return Response.json({ok:false,error:e.message,code:e.code,diagnostic:e.diagnostic||"NONE"},{status:e.status});
      }
      console.error("nex_openai_test_failed","INTERNAL_ERROR");
      return fail("Não foi possível completar o teste de conexão.",503);
    }
  }
  const profiles=items(await svc.NexProfile.filter({organization_id:org},{limit:2}));
  if(profiles.length!==1||profiles[0].setup_completed!==true)return fail("Configure o Nex antes de iniciar os testes.",409);
  const profile=profiles[0];
  const conversations=items(await svc.NexConversation.filter({organization_id:org,actor_email:actor,channel:"preview",contact_key:"preview:"+actor,status:"open"},{limit:2}));
  if(conversations.length>1)return fail("Histórico duplicado; solicite suporte.",409);
  let conv=conversations[0]||null;
  if(action==="reset"){
    if(conv){
      // No destructive delete: archive previous conversation, create fresh preview session.
      await svc.NexConversation.updateMany(
        {id:conv.id,organization_id:org,actor_email:actor,status:"open",updated_date:conv.updated_date},
        {$set:{status:"closed"}}
      );
      return Response.json({ok:true,reset:true});
    }
    return Response.json({ok:true,reset:true});
  }
  if(action==="history"){
    const history=conv?items(await svc.NexConversationMessage.filter(
      {organization_id:org,conversation_id:conv.id},{sort:"-created_date",limit:70}
    )).sort((a,b)=>String(a.created_date).localeCompare(String(b.created_date))).slice(-35):[];
    return Response.json({ok:true,history:history.map(m=>({id:m.id,role:m.role,text:m.text,created_date:m.created_date})),
      greeting:nexGreeting(profile,body.store_name||"a loja")});
  }
  // Fail before creating a chat/session when no API key is available.
  if(!hasApiKey(key()))return fail("Configure NEXTDELIVERY_OPENAI_API_KEY em Segredos do aplicativo (Base44) antes de conversar com o Nex.",503);
  const message=limited(body.message,1501);
  if(message.length<2||message.length>1500)return fail("Digite até 1500 caracteres para testar.",400);
  const requestId=limited(body.request_id,100);
  if(!/^[\w-]{8,100}$/.test(requestId))return fail("Identificador inválido.");
  if(!conv||conv.status==="closed"){
    conv=await svc.NexConversation.create({
      organization_id:org,actor_email:actor,channel:"preview",contact_key:"preview:"+actor,
      customer_label:"Cliente de teste",status:"open",last_message_at:new Date().toISOString()
    });
  }
  const previousReply=items(await svc.NexConversationMessage.filter(
    {organization_id:org,conversation_id:conv.id,request_id:requestId,role:"assistant"},{limit:2}
  ));
  if(previousReply.length)return Response.json({ok:true,reply:previousReply[0].text,reused:true});
  const prior=items(await svc.NexConversationMessage.filter(
    {organization_id:org,conversation_id:conv.id},{sort:"-created_date",limit:24}
  )).sort((a,b)=>String(a.created_date).localeCompare(String(b.created_date))).slice(-12);
  // Read business data only for this organization. These records are never mutated.
  const [stores,products,groups,zones,categories]=await Promise.all([
    svc.StoreProfile.filter({organization_id:org},{limit:2}),
    svc.Product.filter({organization_id:org,active:true},{limit:130}),
    svc.ComplementGroup.filter({organization_id:org,active:true},{limit:170}),
    svc.DeliveryZone.filter({organization_id:org,active:true},{limit:150}),
    svc.ProductCategory.filter({organization_id:org},{limit:150})
  ]);
  const store=items(stores)[0]||null;
  const categoryMap=new Map(items(categories).map(c=>[String(c.id),c]));
  const currentProducts=items(products).filter(p=>!p.category_id||(
    categoryMap.has(String(p.category_id))&&categoryMap.get(String(p.category_id)).active!==false
  ));
  const context=nexBusinessContext({store,products:currentProducts,groups:items(groups),zones:items(zones),categories:items(categories),rules:profile.rules});
  let answer="";
  try{
    const reply=await requestOpenAI({
      key:key(),model:model(),instructions:instructionsForNex(profile,context),
      history:prior,message,maxOutputTokens:profile.short_replies===false?480:320
    });
    answer=nexSafePreview(reply.text);
    if(profile.use_emojis===false)answer=answer.replace(/\p{Extended_Pictographic}/gu,"").replace(/\uFE0F/g,"").trim();
  }catch(error){
    const code=error instanceof NexOpenAIError?error.code:"INTERNAL_ERROR";
    console.warn("nex_openai_preview_unavailable",code,error instanceof NexOpenAIError?error.diagnostic||"NONE":"NONE");
    return fail(error instanceof NexOpenAIError?error.message:"A OpenAI não respondeu agora. Tente novamente.",
      error instanceof NexOpenAIError?error.status:503,code);
  }
  const priorAsk=items(await svc.NexConversationMessage.filter(
    {organization_id:org,conversation_id:conv.id,request_id:requestId,role:"customer"},{limit:2}
  ));
  if(!priorAsk.length)await svc.NexConversationMessage.create({
    organization_id:org,conversation_id:conv.id,role:"customer",text:message,request_id:requestId
  });
  await svc.NexConversationMessage.create({
    organization_id:org,conversation_id:conv.id,role:"assistant",text:answer,request_id:requestId
  });
  await svc.NexConversation.updateMany({id:conv.id,organization_id:org},{$set:{last_message_at:new Date().toISOString(),status:"open"}});
  return Response.json({ok:true,reply:answer});
 }catch(error){
   console.error("preview_nex_failed",error);
   return fail("Não foi possível carregar o teste do Nex.",500);
 }
}

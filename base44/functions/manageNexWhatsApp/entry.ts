import {agentAllowed} from "./faturePlanPolicy.mjs";
import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {ownerAuthorized,items} from "./tenantAuth.mjs";
import {callbackFor,legacyCallbackFor,webhookConfiguration,matchedWebhook,verifiedWebhook,checkoutReady} from "./webhookModel.mjs";
import {
 UazapiFailure,serverConfig,instanceName,providerIdentity,providerJson,encryptToken,decryptToken,
 providerState,providerNumber,pairingView,phoneInternational,sameWhatsAppNumber,publicConnection,remoteInstanceNamed
} from "./uazapi-connection.mjs";
const fail=(message,status=400,code="ERROR")=>Response.json({ok:false,error:message,code},{status});
const clean=(v,max=120)=>String(v??"").trim().slice(0,max);

export default async function(req:Request):Promise<Response>{
 if(req.method!=="POST")return fail("Método não permitido.",405,"METHOD_NOT_ALLOWED");
 try{
  const b44=createClientFromRequest(req);
  const user=await b44.auth.me().catch(()=>null);
  if(!user)return fail("Sua sessão expirou. Faça login novamente.",401,"UNAUTHENTICATED");
  const raw=await req.text();
  if(!raw||raw.length>2200)return fail("Solicitação inválida.",413,"PAYLOAD_TOO_LARGE");
  let b:any;
  try{b=JSON.parse(raw);}catch{return fail("Dados inválidos.",400,"INVALID_JSON");}
  const org=clean(b.organization_id,120);
  const op=clean(b.operation,32);
  if(!org||!["status","diagnose","provision","connect","refresh","disconnect","webhook_state","webhook_errors","enable_test","enable_live","enable_typing","enable_debounce_test","disable_debounce","disable_auto","set_status_notifications"].includes(op))
    return fail("Empresa ou ação inválida.",400,"INVALID_OPERATION");
  if(!(await ownerAuthorized(b44,user,org)))
    return fail("Somente o proprietário desta empresa pode conectar e desconectar o WhatsApp.",403,"FORBIDDEN");
  const svc=b44.asServiceRole.entities;
  if(["webhook_state","webhook_errors","enable_test","enable_live","enable_typing","enable_debounce_test","disable_debounce"].includes(op)&&!await agentAllowed(svc,org))
    return fail("O agente de vendas precisa estar contratado para esta competência.",403,"AGENT_PLAN_REQUIRED");
  const env=(key:string)=>Deno.env.get(key)||"";
  const cfg=serverConfig(env);
  const now=new Date().toISOString();
  const records=items(await svc.NexWhatsAppConnection.filter({organization_id:org,active:true},{limit:3}));
  if(records.length>1)return fail("Existem múltiplas instâncias ativas para esta empresa. Solicite suporte antes de continuar.",409,"DUPLICATE_INSTANCE");
  let conn=records[0]||null;
  const state=()=>({ok:true,provider:"uazapi",serverConfigured:cfg.serverConfigured,
    provisioningConfigured:cfg.provisioningConfigured,connection:publicConnection(conn),
    statusNotificationsEnabled:conn?.status_notifications_enabled===true,
    agentRepliesEnabled:conn?.automation_mode==="live",webhookMode:conn?.automation_mode||"off",debounceEnabled:conn?.debounce_enabled!==false,
    webhookConfigured:Boolean(conn?.webhook_id),testPhoneLast4:clean(conn?.test_phone||"",20).slice(-4),
    testReplySentAt:clean(conn?.test_reply_sent_at,50),testOrderCompletedAt:clean(conn?.test_order_completed_at,50),lastInboundAt:clean(conn?.last_inbound_at,50),
    lastOutboundAt:clean(conn?.last_outbound_at,50),lastAutomationError:clean(conn?.last_automation_error,80)});
  if(op==="diagnose"){
    // Read-only check: never creates, connects or disconnects a provider instance.
    const diagnostics:any={
      targetMatchesPanel:cfg.baseUrl==="https://next-os.uazapi.com",
      baseUrlValid:cfg.serverConfigured,
      adminTokenPresent:!!cfg.adminToken,
      encryptionKeyValid:cfg.encryptionKey.length>=32,
      encryptionKeyDistinct:cfg.keyDistinct,
      providerReachable:false,
      adminAuthenticated:false,
      code:"NOT_CHECKED",
      message:"",
    };
    if(!cfg.serverConfigured){diagnostics.code="BASE_URL_INVALID";diagnostics.message="A Server URL do Next Delivery não é uma URL HTTPS válida.";}
    else if(!diagnostics.targetMatchesPanel){diagnostics.code="SERVER_MISMATCH";diagnostics.message="A Server URL cadastrada não corresponde ao servidor next-os.uazapi.com mostrado no painel.";}
    else if(!cfg.adminToken){diagnostics.code="ADMIN_TOKEN_MISSING";diagnostics.message="Cadastre o Admin Token do servidor UAZAPI no Next Delivery.";}
    else if(!diagnostics.encryptionKeyValid||!diagnostics.encryptionKeyDistinct){diagnostics.code="TOKEN_KEY_INVALID";diagnostics.message="Configure uma chave de criptografia própria, diferente do Admin Token.";}
    else{
      try{
        const listing=await providerJson(fetch,cfg.baseUrl,"/instance/all",{method:"GET",adminToken:cfg.adminToken});
        diagnostics.providerReachable=true;
        diagnostics.adminAuthenticated=true;
        diagnostics.code=!conn&&remoteInstanceNamed(listing,await instanceName(org))?"REMOTE_INSTANCE_EXISTS":"READY";
        diagnostics.message=diagnostics.code==="REMOTE_INSTANCE_EXISTS"?"Já existe uma instância Next Delivery na UAZAPI sem vínculo local. Solicite recuperação, não crie outra.":"Servidor acessível e Admin Token aceito. É possível iniciar a criação da instância.";
      }catch(error){
        diagnostics.code=error instanceof UazapiFailure?error.code:"DIAGNOSTIC_FAILED";
        diagnostics.providerReachable=diagnostics.code==="AUTH_REJECTED"||diagnostics.code.startsWith("PROVIDER_HTTP_")||diagnostics.code.startsWith("REDIRECT_");
        diagnostics.message=error instanceof UazapiFailure?error.message:"Não foi possível concluir a verificação segura da UAZAPI.";
      }
    }
    console.info("nex_uazapi_diagnose",JSON.stringify({code:diagnostics.code,providerReachable:diagnostics.providerReachable,adminAuthenticated:diagnostics.adminAuthenticated}));
    return Response.json({ok:true,diagnostics});
  }
  if(op==="status"){
    if(conn&&cfg.serverConfigured&&cfg.encryptionKey.length>=32){
      try{
        const token=await decryptToken(conn,cfg.encryptionKey);
        const provider=await providerJson(fetch,cfg.baseUrl,"/instance/status",{method:"GET",token});
        const checked=providerState(provider),phone=providerNumber(provider);
        const patch:any={last_checked_at:now,last_error:""};
        if(checked)patch.status=checked;
        if(phone)patch.numero_conectado=phone;
        if(checked==="connected"&&!conn.connected_at)patch.connected_at=now;
        const updated=await svc.NexWhatsAppConnection.updateMany(
          {id:conn.id,organization_id:org,active:true,updated_date:conn.updated_date},{$set:patch}
        );
        if(updated.updated===1)conn={...conn,...patch};
        return Response.json({...state(),statusVerified:!!checked,pairing:pairingView(provider)});
      }catch{
        return Response.json({...state(),statusVerified:false,warning:"Não foi possível confirmar o estado atual na UAZAPI. Use Atualizar status."});
      }
    }
    return Response.json({...state(),statusVerified:!conn});
  }
  if(op==="set_status_notifications"){
    if(typeof b.enabled!=="boolean"||!conn||(b.enabled&&conn.status!=="connected"))return fail("Conecte o número e informe a opção de avisos.",400,"NOTICE_CONFIG_INVALID");
    const patch={status_notifications_enabled:b.enabled};
    const changed=await svc.NexWhatsAppConnection.updateMany({id:conn.id,organization_id:org,active:true,updated_date:conn.updated_date},{$set:patch});
    if(changed.updated!==1)return fail("A conexão mudou. Atualize a página.",409,"VERSION_CONFLICT");
    conn={...conn,...patch};
    return Response.json(state());
  }
  if(op==="disable_auto"){
    if(conn){
      const changed=await svc.NexWhatsAppConnection.updateMany({id:conn.id,organization_id:org,active:true,updated_date:conn.updated_date},{$set:{automation_mode:"off",last_automation_error:""}});
      if(changed.updated!==1)return fail("O estado da automação mudou. Atualize a página.",409,"VERSION_CONFLICT");
      conn={...conn,automation_mode:"off"};
    }
    return Response.json({...state(),automationPaused:true});
  }
  if(!cfg.serverConfigured)return fail("Configure o servidor UAZAPI nas configurações seguras da plataforma.",503,"SERVER_NOT_CONFIGURED");
  if(cfg.encryptionKey.length<32||!cfg.keyDistinct)return fail("A chave de criptografia deve ter pelo menos 32 caracteres e ser diferente do Admin Token.",503,"KEY_NOT_CONFIGURED");
  if(op==="provision"){
    // Retry must not create another phone session for the same organization.
    if(conn)return Response.json({...state(),alreadyProvisioned:true});
    if(!cfg.adminToken)return fail("A criação automática de instâncias ainda precisa do token administrativo da UAZAPI.",503,"ADMIN_TOKEN_NOT_CONFIGURED");
    const name=await instanceName(org);
    const listing=await providerJson(fetch,cfg.baseUrl,"/instance/all",{method:"GET",adminToken:cfg.adminToken});
    if(remoteInstanceNamed(listing,name))return fail("Já existe uma instância desta empresa na UAZAPI sem vínculo local. Solicite recuperação em vez de criar outra.",409,"REMOTE_INSTANCE_EXISTS");
    const payload=await providerJson(fetch,cfg.baseUrl,"/instance/create",{
      method:"POST",adminToken:cfg.adminToken,body:{name}
    });
    const info=providerIdentity(payload);
    if(!info.token)return fail("A UAZAPI não retornou o token da nova instância. Contate o suporte.",502,"TOKEN_NOT_RETURNED");
    const encrypted=await encryptToken(info.token,cfg.encryptionKey);
    // A second check minimizes accidental cross-session creation during repeated clicks.
    const again=items(await svc.NexWhatsAppConnection.filter({organization_id:org,active:true},{limit:3}));
    if(again.length)return fail("A instância foi preparada em outra sessão. Atualize para continuar.",409,"ALREADY_PROVISIONED");
    conn=await svc.NexWhatsAppConnection.create({
      organization_id:org,provider:"uazapi",instance_name:info.name||name,instance_id:info.id,
      ...encrypted,status:"pending",active:true,provisioned_by_nextdelivery:true,
      numero_conectado:"",connected_at:"",last_checked_at:now,last_error:"",
      created_by_email:String(user.email||"").trim().toLowerCase()
    });
    return Response.json({...state(),provisioned:true});
  }
  if(!conn)return fail("Clique em Conectar WhatsApp para preparar a instância da empresa.",404,"INSTANCE_NOT_FOUND");
  if(conn.status==="revoked")return fail("A instância foi revogada. Contate o suporte.",409,"INSTANCE_REVOKED");
  const token=await decryptToken(conn,cfg.encryptionKey);
  const update=async(patch:any)=>{
    const changed=await svc.NexWhatsAppConnection.updateMany(
      {id:conn.id,organization_id:org,active:true,updated_date:conn.updated_date},{$set:patch}
    );
    if(changed.updated!==1)throw new UazapiFailure(409,"A conexão mudou em outra sessão. Atualize o status.","VERSION_CONFLICT");
    conn={...conn,...patch,updated_date:now};
  };
  if(op==="enable_debounce_test"){
    if(conn.status!=="connected"||conn.automation_mode!=="test")
      return fail("A espera inteligente só pode ser habilitada primeiro em modo de teste.",409,"TEST_MODE_REQUIRED");
    await update({debounce_enabled:true});
    return Response.json({...state(),debounceEnabled:true,debounceActivated:true});
  }
  if(op==="disable_debounce"){
    await update({debounce_enabled:false});
    return Response.json({...state(),debounceEnabled:false,debounceDisabled:true});
  }
  if(op==="webhook_errors"){
    if(!conn||conn.status!=="connected")return fail("O número ainda não está conectado.",409,"WHATSAPP_NOT_CONNECTED");
    const result=await providerJson(fetch,cfg.baseUrl,"/webhook/errors",{method:"GET",token});
    const errors=items(result).slice(-8).map(item=>({
      at:clean(item.created,40),event:clean(item.event,30),
      http_status:Number.isInteger(Number(item.status_code))?Number(item.status_code):null,
      stage:clean(item.stage,40),
      // Provider payload may contain token and personal data: NEVER forward it.
      category:item.status_code?"Erro HTTP ao entregar a mensagem":"Falha de entrega no servidor"
    }));
    return Response.json({...state(),recentErrors:errors});
  }
  if(op==="webhook_state"||op==="enable_test"||op==="enable_live"||op==="enable_typing"){
    if(conn.status!=="connected")return fail("Conecte o número antes de configurar o atendimento.",409,"WHATSAPP_NOT_CONNECTED");
    const callback=await callbackFor(cfg.encryptionKey,conn,org);
    const previousCallback=await legacyCallbackFor(cfg.encryptionKey,conn,org);
    const [pRows,sRows]=await Promise.all([
      svc.NexProfile.filter({organization_id:org},{limit:2}),
      svc.StoreProfile.filter({organization_id:org},{limit:2})
    ]);
    const profile=items(pRows)[0]||null,store=items(sRows)[0]||null;
    const activeZones=store?.delivery_fee_mode==="zone"
      ?items(await svc.DeliveryZone.filter({organization_id:org,active:true},{limit:1})).length>0:false;
    const readiness=checkoutReady(store?{...store,has_active_zones:activeZones}:null);
    const profileReady=profile?.setup_completed===true;
    const serviceMode=store?.business_vertical==="services";
    const tested=Boolean(conn.test_reply_sent_at&&(serviceMode||conn.test_order_completed_at));
    let matched=null,previousMatched=null;
    try{
      const existingList=await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"GET",token});
      matched=matchedWebhook(existingList,callback);
      // Exact legacy callback only: never infer ownership from URL prefix or ID.
      previousMatched=matchedWebhook(existingList,previousCallback);
    }catch(error){
      if(op!=="webhook_state")throw error;
      const code=error instanceof UazapiFailure?error.code:"WEBHOOK_CHECK_FAILED";
      // Never claim the personality is missing when only the remote webhook failed.
      console.warn("nex_uazapi_webhook_read_failed",code);
      return Response.json({...state(),webhook:{
        ready:false,profileReady,paymentsReady:readiness.payments,deliveryReady:readiness.delivery,
        serviceMode,tested,canGoLive:false,checkErrorCode:code,
        warning:"Não foi possível verificar o webhook da instância na plataforma de conexão ("+code+"). O WhatsApp segue conectado, mas o atendimento automático permanece desligado."
      }});
    }
    const webhookReady=verifiedWebhook(matched);
    let presenceReady=webhookReady&&Array.isArray(matched.events)&&matched.events.includes("presence");
    // Transparently add typing activity to THIS instance's signed callback.
    // The 3-second silence fallback still works if the provider rejects it.
    if(op==="webhook_state"&&webhookReady&&!presenceReady){
      try{
        await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"POST",token,
         body:webhookConfiguration(callback,matched)});
        const verified=matchedWebhook(await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"GET",token}),callback);
        presenceReady=verifiedWebhook(verified)&&Array.isArray(verified.events)&&verified.events.includes("presence");
      }catch(e){
        console.warn("nex_uazapi_presence_optional",clean(e?.code||"UNSUPPORTED",40));
      }
    }
    if(op==="enable_typing"){
      if(!webhookReady)return fail("Ative e valide o webhook de mensagens antes de habilitar a digitação.",409,"WEBHOOK_NOT_VERIFIED");
      if(!presenceReady){
        // Upgrade only this tenant's exact signed callback on its own instance.
        await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"POST",token,
         body:webhookConfiguration(callback,matched)});
        const updatedRows=await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"GET",token});
        const updated=matchedWebhook(updatedRows,callback);
        if(!verifiedWebhook(updated)||!updated.events.includes("presence"))
         return fail("A UAZAPI ainda não confirmou o evento de digitação. O atendimento continua disponível.",502,"PRESENCE_NOT_VERIFIED");
      }
      return Response.json({...state(),typingSubscribed:true});
    }
    if(op==="webhook_state")return Response.json({...state(),webhook:{
      ready:webhookReady,presenceReady,profileReady,paymentsReady:readiness.payments,deliveryReady:readiness.delivery,
      serviceMode,
      tested,canGoLive:webhookReady&&profileReady&&readiness.ready&&tested,
      warning:!profileReady?"Configure o nome do atendente em Nex IA.":
        !webhookReady&&previousMatched?"O webhook desta empresa ainda usa o endereço anterior. Ative um teste para migrar a URL com verificação.":
        serviceMode&&!readiness.ready?"Habilite solicitações de agendamento nas configurações do serviço.":
        !readiness.payments?"Cadastre formas de pagamento em Configurações.":
        !readiness.delivery?"Configure taxas de entrega em Configurações.":""
    }});
    if(!profileReady)return fail("Configure e salve a personalidade do atendente na aba Nex IA antes de ativar.",409,"NEX_PROFILE_REQUIRED");
    if(op==="enable_live"){
      if(!webhookReady||!tested||!readiness.ready)
        return fail("Conclua um atendimento de teste, configure pagamentos e taxas e confira o webhook antes de liberar todos os clientes.",409,"LIVE_NOT_READY");
      if(b.confirm_live!==true)return fail("Confirmação explícita necessária para atendimento em produção.",400,"LIVE_CONFIRM_REQUIRED");
      await update({automation_mode:"live"});
      return Response.json({...state(),activated:true});
    }
    const testPhone=phoneInternational(b.test_phone);
    if(!testPhone)
      return fail("Informe o telefone de teste com DDI 55, DDD e número.",400,"TEST_PHONE_REQUIRED");
    if(sameWhatsAppNumber(testPhone,conn.numero_conectado))
      return fail("O telefone de teste é o mesmo WhatsApp conectado à loja (inclusive considerando o nono dígito). Use outro número para testar.",400,"TEST_PHONE_IS_STORE");
    if(!webhookReady||!presenceReady){
      // Action add/update affects only THIS instance's webhook. Never touch
      // UAZAPI global webhook or another app's existing webhook.
      // Reuse only this instance\'s exact old signed callback ID on domain migration.
      const payload=webhookConfiguration(callback,matched||previousMatched);
      await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"POST",token,body:payload});
      const after=await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"GET",token});
      matched=matchedWebhook(after,callback);
      if(!verifiedWebhook(matched))return fail("A UAZAPI não confirmou o webhook. A automação segue desligada.",502,"WEBHOOK_NOT_VERIFIED");
    }
    await update({automation_mode:"test",test_phone:testPhone,webhook_id:String(matched.id||"").slice(0,120),
      webhook_enabled_at:now,last_automation_error:""});
    return Response.json({...state(),activated:true,webhook:{ready:true,profileReady:true,tested}});
  }
  if(op==="refresh"){
    try{
      const provider=await providerJson(fetch,cfg.baseUrl,"/instance/status",{method:"GET",token});
      const checked=providerState(provider);
      const phone=providerNumber(provider);
      const patch:any={last_checked_at:now,last_error:""};
      if(checked)patch.status=checked;
      if(phone)patch.numero_conectado=phone;
      if(checked==="connected"&&!conn.connected_at)patch.connected_at=now;
      await update(patch);
      return Response.json({...state(),statusVerified:!!checked,pairing:checked==="connected"?null:pairingView(provider)});
    }catch(error){
      // Never overwrite 'connected' with 'disconnected' on transient network failure.
      if(error instanceof UazapiFailure && error.code!=="VERSION_CONFLICT"){
        await svc.NexWhatsAppConnection.updateMany(
          {id:conn.id,organization_id:org,active:true,updated_date:conn.updated_date},
          {$set:{last_error:clean(error.message,250),last_checked_at:now}}
        ).catch(()=>undefined);
      }
      throw error;
    }
  }
  if(op==="connect"){
    if(conn.status==="connected")return Response.json({...state(),alreadyConnected:true,pairing:null});
    const mode=b.mode==="pairing"?"pairing":"qr";
    const phone=mode==="pairing"?phoneInternational(b.phone):"";
    if(mode==="pairing"&&!phone)return fail("Informe um número com DDI e DDD para gerar o código de pareamento.",400,"PAIRING_PHONE_REQUIRED");
    const provider=await providerJson(fetch,cfg.baseUrl,"/instance/connect",{
      method:"POST",token,body:phone?{phone}:{}
    });
    const checked=providerState(provider);
    await update({status:checked==="connected"?"connected":"connecting",last_error:"",last_checked_at:now,
      ...(checked==="connected"?{connected_at:now,numero_conectado:providerNumber(provider)||conn.numero_conectado||""}:{})});
    return Response.json({...state(),statusVerified:checked==="connected",pairing:checked==="connected"?null:pairingView(provider)});
  }
  if(op==="disconnect"){
    if(conn.status==="disconnected")return Response.json({...state(),alreadyDisconnected:true,pairing:null});
    await providerJson(fetch,cfg.baseUrl,"/instance/disconnect",{method:"POST",token,body:{}});
    await update({status:"disconnected",last_error:"",last_checked_at:now,connected_at:"",numero_conectado:""});
    return Response.json({...state(),disconnected:true,pairing:null});
  }
  return fail("Ação não permitida.",400,"UNSUPPORTED_OPERATION");
 }catch(error){
  if(error instanceof UazapiFailure)return fail(error.message,error.status,error.code);
  console.error("manage_nex_whatsapp_failed",error instanceof Error?error.name:"unknown");
  return fail("Falha ao controlar a conexão do WhatsApp. Nenhuma credencial foi exposta.",500,"INTERNAL_ERROR");
 }
}

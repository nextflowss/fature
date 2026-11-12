import {createClientFromRequest} from "npm:@base44/sdk@0.8.59";
import {ownerAuthorized,items} from "./tenantAuth.mjs";
import {
 UazapiFailure,serverConfig,instanceName,providerIdentity,providerJson,encryptToken,decryptToken,
 providerState,providerNumber,pairingView,phoneInternational,publicConnection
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
  if(!org||!["status","provision","connect","refresh","disconnect"].includes(op))
    return fail("Empresa ou ação inválida.",400,"INVALID_OPERATION");
  if(!(await ownerAuthorized(b44,user,org)))
    return fail("Somente o proprietário desta empresa pode conectar e desconectar o WhatsApp.",403,"FORBIDDEN");
  const svc=b44.asServiceRole.entities;
  const env=(key:string)=>Deno.env.get(key)||"";
  const cfg=serverConfig(env);
  const now=new Date().toISOString();
  const records=items(await svc.NexWhatsAppConnection.filter({organization_id:org,active:true},{limit:3}));
  if(records.length>1)return fail("Existem múltiplas instâncias ativas para esta empresa. Solicite suporte antes de continuar.",409,"DUPLICATE_INSTANCE");
  let conn=records[0]||null;
  const state=()=>({ok:true,provider:"uazapi",serverConfigured:cfg.serverConfigured,
    provisioningConfigured:cfg.provisioningConfigured,connection:publicConnection(conn),
    agentRepliesEnabled:false});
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
  if(!cfg.serverConfigured)return fail("Configure o servidor UAZAPI nas configurações seguras da plataforma.",503,"SERVER_NOT_CONFIGURED");
  if(cfg.encryptionKey.length<32)return fail("A chave de criptografia das instâncias ainda não foi configurada.",503,"KEY_NOT_CONFIGURED");
  if(op==="provision"){
    // Retry must not create another phone session for the same organization.
    if(conn)return Response.json({...state(),alreadyProvisioned:true});
    if(!cfg.adminToken)return fail("A criação automática de instâncias ainda precisa do token administrativo da UAZAPI.",503,"ADMIN_TOKEN_NOT_CONFIGURED");
    const name=await instanceName(org);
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

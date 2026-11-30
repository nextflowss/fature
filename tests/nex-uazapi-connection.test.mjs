import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
 UazapiFailure,serverConfig,instanceName,providerIdentity,providerJson,
 encryptToken,decryptToken,providerState,providerNumber,pairingView,phoneInternational,publicConnection,networkErrorKind,remoteInstanceNamed,resolveProviderRedirect
} from "../base44/functions/manageNexWhatsApp/uazapi-connection.mjs";
import {ownerAuthorized} from "../base44/functions/manageNexWhatsApp/tenantAuth.mjs";
const read=path=>fs.readFileSync(path,"utf8");
const envGood=key=>({
 NEXTDELIVERY_UAZAPI_BASE_URL:"https://minha-conta.uazapi.com/",
 NEXTDELIVERY_UAZAPI_ADMIN_TOKEN:"adm-token-exemplo",
 NEXTDELIVERY_WHATSAPP_TOKEN_KEY:"1234567890abcdefghijklmnopqrstuvwxyz"
}[key]||"");
test("server config exige HTTPS e admin/token-key para provisionamento",()=>{
 const good=serverConfig(envGood);
 assert.equal(good.baseUrl,"https://minha-conta.uazapi.com");
 assert.equal(good.serverConfigured,true);
 assert.equal(good.provisioningConfigured,true);
 assert.equal(serverConfig(key=>key==="NEXTDELIVERY_UAZAPI_BASE_URL"?"http://unsafe.test":envGood(key)).serverConfigured,false);
 assert.equal(serverConfig(key=>key==="NEXTDELIVERY_WHATSAPP_TOKEN_KEY"?"short":envGood(key)).provisioningConfigured,false);
 assert.equal(serverConfig(key=>key==="NEXTDELIVERY_WHATSAPP_TOKEN_KEY"?envGood("NEXTDELIVERY_UAZAPI_ADMIN_TOKEN"):envGood(key)).provisioningConfigured,false);
 assert.equal(serverConfig(envGood).keyDistinct,true);
});
test("nome de instância é determinístico por empresa e não reutiliza o nome do Next OS",async()=>{
 const first=await instanceName("empresa-A");
 assert.match(first,/^nextdelivery-[0-9a-f]{24}$/);
 assert.equal(first,await instanceName("empresa-A"));
 assert.notEqual(first,await instanceName("empresa-B"));
 assert.doesNotMatch(first,/nextos/);
});
test("token é criptografado com AES-GCM, recuperável somente com a chave correta",async()=>{
 const key=envGood("NEXTDELIVERY_WHATSAPP_TOKEN_KEY");
 const token="inst-token-123-secreto";
 const encrypted=await encryptToken(token,key);
 assert.notEqual(encrypted.token_ciphertext,token);
 assert.match(encrypted.token_iv,/^[A-Za-z0-9+/=]+$/);
 assert.equal(await decryptToken(encrypted,key),token);
 await assert.rejects(()=>decryptToken(encrypted,"chave-errada-com-mais-de-trinta-caracteres"));
 await assert.rejects(()=>encryptToken(token,"short"));
});
test("chave diferente produz criptografia distinta mesmo com o mesmo token",async()=>{
 const key=envGood("NEXTDELIVERY_WHATSAPP_TOKEN_KEY");
 const a=await encryptToken("same-token",key),b=await encryptToken("same-token",key);
 assert.notEqual(a.token_ciphertext,b.token_ciphertext);
 assert.notEqual(a.token_iv,b.token_iv);
});
test("telefones para pareamento normalizados para o formato internacional",()=>{
 assert.equal(phoneInternational("(98) 99999-9999"),"5598999999999");
 assert.equal(phoneInternational("55 98 99999-9999"),"5598999999999");
 assert.equal(phoneInternational("1234"),"");
 assert.equal(phoneInternational("a".repeat(100)),"");
});
test("status do provedor reconhece connected, connecting, disconnected e hibernated",()=>{
 assert.equal(providerState({instance:{status:"connected"}}),"connected");
 assert.equal(providerState({data:{instance:{status:"connecting"}}}),"connecting");
 assert.equal(providerState({status:"hibernated"}),"hibernated");
 assert.equal(providerState({instance:{status:"desconnected"}}),"disconnected");
 assert.equal(providerState({status:"success"}),"");
 assert.equal(providerNumber({owner:"5598999999999@s.whatsapp.net"}),"5598999999999");
});
test("token e identificador da nova instância suportam formatos aninhados",()=>{
 assert.deepEqual(providerIdentity({instance:{token:"t",name:"delivery-X",id:"123"}}),{token:"t",name:"delivery-X",id:"123"});
 assert.equal(providerIdentity({data:{token:"secret"}}).token,"secret");
});
test("pareamento por QR base64, data URL e código, sem URLs externas",()=>{
 const png="A".repeat(400)+"==";
 const qr=pairingView({instance:{qrcode:png}});
 assert.match(qr.qrCode,/^data:image\/png;base64,/);
 const pair=pairingView({data:{paircode:"ABCD-EFGH",request_id:"req-123"}});
 assert.equal(pair.pairingCode,"ABCD-EFGH");
 assert.equal(pair.requestId,"req-123");
 assert.equal(pairingView({qrcode:"https://attacker.invalid/steal"}).qrCode,"");
 assert.equal(pairingView({code:"tokencurious"}).pairingCode,""); // ambiguous token-like field cannot leak into UI
 const raw="2@"+("A".repeat(180))+",X";
 assert.equal(pairingView({qr:raw}).qrText,raw);
 assert.equal(pairingView({qr:"not-a-qr-string"}).qrText,"");
});
test("request UAZAPI usa cabeçalho seguro, HTTPS e examina redirecionamento manualmente",async()=>{
 let request;
 const fake=async(url,opts)=>{
  request={url,opts};
  return {ok:true,status:200,json:async()=>({instance:{status:"connected"}})};
 };
 const p=await providerJson(fake,"https://example.uazapi.com","/instance/status",{method:"GET",token:"token-de-teste"});
 assert.equal(p.instance.status,"connected");
 assert.equal(request.url,"https://example.uazapi.com/instance/status");
 assert.equal(request.opts.redirect,"manual");
 assert.equal(request.opts.headers.token,"token-de-teste");
 assert.equal(request.opts.headers.admintoken,undefined);
 assert.equal(request.opts.method,"GET");
});
test("GET com redirecionamento HTTPS no mesmo servidor funciona sem enviar o token para outro domínio",async()=>{
 const requests=[];
 const fake=async(url,options)=>{
  requests.push({url,options});
  if(requests.length===1)return {status:308,ok:false,headers:{get:key=>key==="location"?"/instance/all/":null}};
  return {status:200,ok:true,json:async()=>({instances:[]})};
 };
 const response=await providerJson(fake,"https://loja.uazapi.com","/instance/all",{method:"GET",adminToken:"admin-test"});
 assert.deepEqual(response,{instances:[]});
 assert.equal(requests.length,2);
 assert.equal(requests[1].url,"https://loja.uazapi.com/instance/all/");
 assert.equal(requests[1].options.headers.admintoken,"admin-test");
 assert.equal(requests[1].options.redirect,"manual");
});
test("redirecionamento externo é bloqueado sem vazamento da credencial",async()=>{
 let attempts=0;
 const fake=async()=>{attempts++;return {status:302,ok:false,headers:{get:()=>"https://login.outrodominio.com/capturar"}};};
 await assert.rejects(()=>providerJson(fake,"https://loja.uazapi.com","/instance/all",{method:"GET",adminToken:"admin-secret"}),e=>{
  assert.equal(e.code,"REDIRECT_CROSS_ORIGIN");
  assert.equal(e.message.includes("admin-secret"),false);
  return true;
 });
 assert.equal(attempts,1);
});
test("redirecionamento de GET para login interno e URL com query não são aceitos",async()=>{
 const origin="https://loja.uazapi.com";
 for(const target of ["/login","/instance/all?token=abc","http://loja.uazapi.com/instance/all"]){
  assert.throws(()=>resolveProviderRedirect(origin,origin+"/instance/all",target,"GET",302),
   e=>["REDIRECT_CROSS_ORIGIN","REDIRECT_UNSAFE_PATH"].includes(e.code));
 }
});
test("POST só pode seguir redirecionamento 307/308 canônico, nunca 302, outro caminho ou outro host",async()=>{
 const origin="https://loja.uazapi.com";
 assert.equal(resolveProviderRedirect(origin,origin+"/instance/create","/instance/create/","POST",307),origin+"/instance/create/");
 for(const [loc,status] of [["/instance/create/",302],["/instance/disconnect",307],["https://evil.example/test",308]]){
  assert.throws(()=>resolveProviderRedirect(origin,origin+"/instance/create",loc,"POST",status));
 }
 let calls=0;
 const fake=async(url)=>{calls++;return calls===1?{status:307,ok:false,headers:{get:()=>"/instance/create/"}}:{status:200,ok:true,json:async()=>({token:"example"})};};
 const result=await providerJson(fake,origin,"/instance/create",{method:"POST",adminToken:"admin",body:{name:"test"}});
 assert.equal(result.token,"example");
 assert.equal(calls,2);
});
test("redirecionamento em ciclo e resposta sem Location interrompem a operação",async()=>{
 const origin="https://loja.uazapi.com";
 let hits=0;
 await assert.rejects(()=>providerJson(async()=>{hits++;return {status:308,ok:false,headers:{get:()=>hits%2===1?"/instance/all/":"/instance/all"}};},origin,"/instance/all"),
  e=>e.code==="REDIRECT_TOO_MANY");
 assert.equal(hits,3);
 await assert.rejects(()=>providerJson(async()=>({status:302,ok:false,headers:{get:()=>null}}),origin,"/instance/all"),
  e=>e.code==="REDIRECT_NO_LOCATION");
});
test("erro 401 ou 429 não devolve token nem conteúdo potencialmente sensível do provedor",async()=>{
 const fake401=async()=>({ok:false,status:401,json:async()=>({error:"token-de-teste"})});
 await assert.rejects(()=>providerJson(fake401,"https://example.uazapi.com","/instance/status",{token:"token-de-teste"}),e=>{
   assert.equal(e.status,502);
   assert.equal(e.message.includes("token-de-teste"),false);
   return true;
 });
 const fake429=async()=>({ok:false,status:429,json:async()=>({})});
 await assert.rejects(()=>providerJson(fake429,"https://example.uazapi.com","/instance/status",{token:"t"}),e=>e.status===429);
});
test("provedor indisponível não retorna dados antigos como nova confirmação",async()=>{
 await assert.rejects(()=>providerJson(async()=>{throw new Error("sensitive-token");},"https://example.uazapi.com","/instance/status",{token:"t"}),e=>{
   assert.equal(e.code,"NETWORK_FAILURE");assert.equal(e.message.includes("sensitive-token"),false);return true;
 });
});
test("falhas de rede apresentam categoria sanitizada sem revelar segredos",()=>{
 assert.equal(networkErrorKind({name:"TimeoutError",message:"The operation timed out"}),"NETWORK_TIMEOUT");
 assert.equal(networkErrorKind({message:"fetch failed",cause:{code:"ENOTFOUND"}}),"DNS_FAILURE");
 assert.equal(networkErrorKind({message:"invalid peer certificate"}),"TLS_FAILURE");
 assert.equal(networkErrorKind({message:"redirect encountered"}),"REDIRECT_BLOCKED");
 assert.equal(networkErrorKind({message:"fetch failed",cause:{code:"ECONNREFUSED"}}),"CONNECTION_FAILURE");
 assert.equal(networkErrorKind({message:"some private token"}),"NETWORK_FAILURE");
});
test("diagnóstico UAZAPI é read-only, valida token e evita criação se não estiver pronto",()=>{
 const fn=read("base44/functions/manageNexWhatsApp/entry.ts");
 const section=fn.split("if(op===\"diagnose\")")[1].split("if(op===\"status\")")[0];
 assert.match(section,/providerJson\(fetch,cfg\.baseUrl,"\/instance\/all",\{method:"GET",adminToken:cfg\.adminToken\}\)/);
 assert.match(section,/targetMatchesPanel/);
 assert.match(section,/encryptionKeyDistinct/);
 assert.match(section,/AUTH_REJECTED/);
 assert.doesNotMatch(section,/\/instance\/create|\/instance\/disconnect|\.create\(/);
 const ui=read("src/components/delivery/nex/NexWhatsAppPanel.jsx");
 assert.match(ui,/Verificar conexão/);
 assert.match(ui,/const checked=await call\("diagnose"\)/);
 assert.match(ui,/if\(checked\.diagnostics\?\.code!=="READY"\)throw/);
});
test("instância remota órfã é detectada pelo nome sem revelar instâncias alheias",()=>{
 assert.equal(remoteInstanceNamed({instances:[{name:"nextos-principal"},{name:"nextdelivery-abcd"}]},"nextdelivery-abcd"),true);
 assert.equal(remoteInstanceNamed({data:{items:[{instance:{name:"nextdelivery-123"}}]}},"nextdelivery-123"),true);
 assert.equal(remoteInstanceNamed([{name:"outra-loja"}],"nextdelivery-123"),false);
 assert.equal(remoteInstanceNamed({},"nextdelivery-123"),false);
 const fn=read("base44/functions/manageNexWhatsApp/entry.ts");
 assert.match(fn,/REMOTE_INSTANCE_EXISTS/);
 assert.match(fn,/if\(remoteInstanceNamed\(listing,name\)\)return fail/);
});
test("resposta pública não vaza credenciais, só final do número",()=>{
 const publicRow=publicConnection({status:"connected",instance_name:"nextdelivery-X",numero_conectado:"5598999999999",token_ciphertext:"secret",token_iv:"secret-iv"});
 assert.equal(publicRow.connected,true);
 assert.equal(publicRow.numberLast4,"9999");
 assert.equal(JSON.stringify(publicRow).includes("secret"),false);
 assert.equal(JSON.stringify(publicRow).includes("5598999999999"),false);
});
test("autorização do proprietário é por empresa, funcionários não controlam instância",async()=>{
 const fake={asServiceRole:{entities:{
 TenantMembership:{filter:async q=>q.user_email==="dono@teste.com"?
 [{access_role:"owner",active:true,organization_id:"empresa-A",user_email:"dono@teste.com"}]:[]},
 Tenant:{filter:async q=>q.organization_id==="empresa-A"?[{organization_id:"empresa-A",active:true}]:[]}
 }}};
 assert.equal(await ownerAuthorized(fake,{role:"user",email:"dono@teste.com"},"empresa-A"),true);
 assert.equal(await ownerAuthorized(fake,{role:"user",email:"dono@teste.com"},"empresa-B"),false);
 assert.equal(await ownerAuthorized(fake,{role:"user",email:"func@teste.com"},"empresa-A"),false);
});
test("entidade do WhatsApp impede leitura e escrita direta por tenant, token cifrado no servidor",()=>{
 const e=JSON.parse(read("base44/entities/NexWhatsAppConnection.jsonc"));
 for(const action of ["read","create","update","delete"])assert.equal(e.rls[action].user_condition.role,"admin");
 assert.equal(e.properties.token_ciphertext.type,"string");
 assert.equal(e.properties.organization_id.type,"string");
});
test("backend tem proteção por empresa, estados, ações e não usa webhook global do Next OS",()=>{
 const fn=read("base44/functions/manageNexWhatsApp/entry.ts");
 for(const action of ['"status"','"diagnose"','"provision"','"connect"','"refresh"','"disconnect"'])assert.ok(fn.includes(action),action);
 assert.match(fn,/ownerAuthorized\(b44,user,org\)/);
 assert.match(fn,/NexWhatsAppConnection\.filter\(\{organization_id:org,active:true\}/);
 assert.match(fn,/\/instance\/create/);
 assert.match(fn,/\/instance\/connect/);
 assert.match(fn,/\/instance\/status/);
 assert.match(fn,/statusVerified/);
 assert.match(fn,/\/instance\/disconnect/);
 assert.match(fn,/updated_date:conn\.updated_date/);
 assert.doesNotMatch(fn,/\/globalwebhook/);
 assert.doesNotMatch(fn,/NEXTOS_UAZAPI/);
 assert.doesNotMatch(fn,/token_ciphertext:/);
});
test("a UI oferece QR/código/status/desconexão, não mostra token",()=>{
 const ui=read("src/components/delivery/nex/NexWhatsAppPanel.jsx");
 const root=read("src/components/delivery/IntegrationsWorkspace.jsx");
 const nex=read("src/components/delivery/nex/NexPanel.jsx");
 assert.match(ui,/Gerar QR Code/);
 assert.match(ui,/QRCodeSVG/);
 assert.match(ui,/pairing\?\.qrText/);
 assert.match(ui,/Usar código/);
 assert.match(ui,/Atualizar status/);
 assert.match(ui,/Desconectar/);
 assert.match(ui,/window\.confirm/);
 assert.match(ui,/setInterval/);
 assert.match(root,/<NexWhatsAppPanel key=\{organizationId\}/);
 assert.doesNotMatch(nex,/<NexWhatsAppPanel/);
 assert.doesNotMatch(ui,/NEXTDELIVERY_UAZAPI_ADMIN_TOKEN/);
 assert.doesNotMatch(ui,/token_ciphertext/);
});

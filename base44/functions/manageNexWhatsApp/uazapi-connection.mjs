// UAZAPI transport and cryptography. Server-only; never import this into the browser.
export class UazapiFailure extends Error {
  constructor(status,message,code){super(message);this.status=status;this.code=code;}
}
const plain=(v,max=500)=>String(v??"").trim().slice(0,max);
export const fromRows=r=>Array.isArray(r)?r:Array.isArray(r?.items)?r.items:[];
export function phoneInternational(v){
  const digits=plain(v,35).replace(/\D/g,"");
  if(/^\d{10,11}$/.test(digits))return "55"+digits;
  if(/^\d{12,15}$/.test(digits))return digits;
  return "";
}
// Brazilian WhatsApp mobile numbers can contain an optional ninth digit.
export function sameWhatsAppNumber(a,b){
 const left=phoneInternational(a),right=phoneInternational(b);
 if(!left||!right)return false;
 if(left===right)return true;
 if(!left.startsWith("55")||!right.startsWith("55"))return false;
 if(![12,13].includes(left.length)||![12,13].includes(right.length))return false;
 const normalized=value=>value.length===13&&value[4]==="9"?value.slice(0,4)+value.slice(5):value;
 return normalized(left)===normalized(right);
}
export function providerState(p){
  const candidates=[p?.instance?.status,p?.data?.instance?.status,p?.data?.status,p?.connection?.status,p?.status,p?.response];
  for(const value of candidates){
    if(typeof value!=="string")continue;
    const state=value.toLowerCase().trim();
    if(["connected","open","online"].includes(state))return "connected";
    if(["connecting","pairing"].includes(state))return "connecting";
    if(["disconnected","desconnected","close","offline","logout"].includes(state))return "disconnected";
    if(state==="hibernated")return "hibernated";
  }
  return "";
}
export function providerNumber(p){
 const val=[p?.instance?.owner,p?.instance?.phone,p?.instance?.number,p?.owner,p?.phone,p?.number,p?.data?.instance?.owner,p?.data?.owner,p?.data?.phone].find(x=>typeof x==="string"&&/\d/.test(x));
 return phoneInternational(val)||"";
}
export function providerIdentity(p){
 const inst=p?.instance||p?.data?.instance||p?.data||{};
 return {
  token:plain(p?.token||inst?.token||p?.data?.token,4000),
  id:plain(p?.id||inst?.id||p?.instanceId||p?.data?.id,120),
  name:plain(p?.name||inst?.name||p?.instanceName||p?.data?.name,160)
 };
}
function fromQr(v){
 if(typeof v!=="string")return "";
 const raw=v.trim();
 if(raw.length>300000)return "";
 if(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/i.test(raw))return raw.replace(/\s/g,"");
 if(raw.length>300&&/^[A-Za-z0-9+/=\r\n]+$/.test(raw))return "data:image/png;base64,"+raw.replace(/\s/g,"");
 return "";
}
export function pairingView(p){
 const arr=[p,p?.instance,p?.data,p?.data?.instance].filter(x=>x&&typeof x==="object");
 let qrCode="",qrText="",pairingCode="",requestId="";
 for(const src of arr){
   for(const k of ["qrCode","qrcode","qr","base64","image","qr_code"]){
     const raw=typeof src[k]==="string"?src[k].trim():"";
     qrCode=qrCode||fromQr(src[k])||fromQr(src[k]?.base64)||fromQr(src[k]?.image)||fromQr(src[k]?.data);
     // Some UAZAPI versions return a raw WhatsApp pairing string, not an image.
     if(!qrText&&raw.length>=40&&raw.length<=2900&&/^[12]@[^\s]+$/.test(raw))qrText=raw;
   }
   for(const k of ["paircode","pairingCode","pairing_code","code"]){
     const code=plain(src[k],45);
     const valid=k==="code"?/^[A-Z0-9-]{6,16}$/.test(code):/^[A-Za-z0-9-]{6,16}$/.test(code);
     if(valid){pairingCode=pairingCode||code;}
   }
   requestId=requestId||plain(src.request_id||src.requestId,120);
 }
 return {qrCode,qrText,pairingCode,requestId};
}
function b64(bytes){
 let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);
}
function bytes(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
async function aes(secret,use){
 const material=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
 return crypto.subtle.importKey("raw",material,{name:"AES-GCM"},false,[use]);
}
export async function encryptToken(token,secret){
 if(!token||!secret||secret.length<32)throw new UazapiFailure(503,"A chave de proteção das instâncias não está configurada.","KEY_MISSING");
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},await aes(secret,"encrypt"),new TextEncoder().encode(token));
 return {token_ciphertext:b64(new Uint8Array(ciphertext)),token_iv:b64(iv),token_key_version:"nex_uazapi_v1"};
}
export async function decryptToken(row,secret){
 if(!row?.token_ciphertext||!row?.token_iv||!secret||secret.length<32)throw new UazapiFailure(503,"Credencial da instância indisponível. Consulte o suporte.","TOKEN_UNAVAILABLE");
 try{
 const plainBytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(row.token_iv)},await aes(secret,"decrypt"),bytes(row.token_ciphertext));
 return new TextDecoder().decode(plainBytes);
 }catch{throw new UazapiFailure(503,"Não foi possível recuperar a credencial da instância.","TOKEN_DECRYPT_FAILED");}
}
export function serverConfig(env){
 const raw=plain(env("NEXTDELIVERY_UAZAPI_BASE_URL"),750).replace(/\/+$/,"");
 let baseUrl="";
 try{
  const url=new URL(raw);
  if(url.protocol==="https:"&&!url.username&&!url.password&&!url.search&&!url.hash&&!url.pathname.replace(/\//g,""))baseUrl=url.origin;
 }catch{}
 const adminToken=plain(env("NEXTDELIVERY_UAZAPI_ADMIN_TOKEN"),4000);
 const encryptionKey=plain(env("NEXTDELIVERY_WHATSAPP_TOKEN_KEY"),4000);
 // The platform admin token MUST NOT double as the AES-GCM encryption key.
 const keyDistinct=Boolean(adminToken&&encryptionKey&&adminToken!==encryptionKey);
 return {baseUrl,adminToken,encryptionKey,keyDistinct,
  serverConfigured:!!baseUrl,
  provisioningConfigured:!!(baseUrl&&adminToken&&encryptionKey.length>=32&&keyDistinct)};
}
export async function instanceName(org){
 const data=new TextEncoder().encode(String(org));
 const hashed=await crypto.subtle.digest("SHA-256",data);
 return "nextdelivery-"+Array.from(new Uint8Array(hashed)).slice(0,12).map(x=>x.toString(16).padStart(2,"0")).join("");
}
export function remoteInstanceNamed(payload,instanceName){
 const desired=String(instanceName||"").toLowerCase().trim();
 if(!desired)return false;
 const candidates=[payload,payload?.instances,payload?.items,payload?.list,payload?.data,payload?.data?.instances,payload?.data?.items,payload?.result,payload?.result?.instances];
 for(const collection of candidates){
  if(!Array.isArray(collection))continue;
  if(collection.some(item=>String(item?.name||item?.instance?.name||item?.instanceName||"").trim().toLowerCase()===desired))return true;
 }
 return false;
}
export function networkErrorKind(error){
 const msg=String(error?.message||"")+" "+String(error?.cause?.message||"")+" "+String(error?.cause?.code||"");
 if(/redirect|location|opaqueredirect/i.test(msg))return "REDIRECT_BLOCKED";
 if(/TimeoutError|AbortError|timed?\s*out|ETIMEDOUT|deadline/i.test(msg)||["TimeoutError","AbortError"].includes(error?.name))return "NETWORK_TIMEOUT";
 if(/ENOTFOUND|EAI_AGAIN|dns|name or service not known|lookup/i.test(msg))return "DNS_FAILURE";
 if(/certificate|CERT_|TLS|SSL|self.signed|hostname mismatch/i.test(msg))return "TLS_FAILURE";
 if(/ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ECONNRESET/i.test(msg))return "CONNECTION_FAILURE";
 return "NETWORK_FAILURE";
}
// Resolve redirects manually. Credentials are NEVER forwarded to another origin.
export function resolveProviderRedirect(baseUrl,currentUrl,location,method,status){
 if(typeof location!=="string"||!location.trim()||location.length>2048)
   throw new UazapiFailure(502,"A UAZAPI pediu redirecionamento sem informar o destino.","REDIRECT_NO_LOCATION");
 let base,current,next;
 try{
   base=new URL(baseUrl);
   current=new URL(currentUrl);
   next=new URL(location,current);
 }catch{throw new UazapiFailure(502,"A UAZAPI devolveu um redirecionamento inválido.","REDIRECT_INVALID");}
 if(next.origin!==base.origin||next.protocol!=="https:"||next.username||next.password)
   throw new UazapiFailure(502,"A UAZAPI redirecionou para outro domínio. O Admin Token não foi encaminhado por segurança.","REDIRECT_CROSS_ORIGIN");
 if(next.search||next.hash||!/^(?:\/instance\/[a-z0-9/-]+\/?|\/webhook(?:\/errors)?\/?|\/send\/text\/?)$/i.test(next.pathname))
   throw new UazapiFailure(502,"A UAZAPI redirecionou para uma rota não autorizada. O token foi protegido.","REDIRECT_UNSAFE_PATH");
 if(method!=="GET"){
   const canonical=p=>p.replace(/\/+$/,"");
   if(![307,308].includes(status)||canonical(next.pathname)!==canonical(current.pathname))
     throw new UazapiFailure(502,"A UAZAPI pediu um redirecionamento incompatível com esta operação. Não repetimos o pedido.","REDIRECT_UNSAFE_METHOD");
 }
 if(next.href===current.href)
   throw new UazapiFailure(502,"A UAZAPI enviou um redirecionamento em ciclo.","REDIRECT_LOOP");
 return next.href;
}
export async function providerJson(fetchImpl,baseUrl,path,params={}){
 const {method="GET",token="",adminToken="",body=null}=params;
 if(!baseUrl||!/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path))throw new UazapiFailure(503,"Servidor da UAZAPI não configurado.","BASE_URL_REQUIRED");
 const headers={"content-type":"application/json",accept:"application/json"};
 if(token)headers.token=token;
 if(adminToken)headers.admintoken=adminToken;
 let response;
 let currentUrl=baseUrl+path;
 const signal=AbortSignal.timeout(15000);
 for(let hops=0;hops<=2;hops++){
   try{
     response=await fetchImpl(currentUrl,{method,headers,body:body===null?undefined:JSON.stringify(body),redirect:"manual",signal});
   }catch(error){
     const code=networkErrorKind(error);
     // Sanitized diagnostics only: no credentials, host, response body or URLs.
     console.warn("nex_uazapi_transport",JSON.stringify({method,path,code}));
     const message=code==="NETWORK_TIMEOUT"?"A conexão com a UAZAPI excedeu 15 segundos.":
       code==="DNS_FAILURE"?"O endereço do servidor UAZAPI não pôde ser localizado (DNS).":
       code==="TLS_FAILURE"?"Falha na validação HTTPS do servidor UAZAPI.":
       code==="REDIRECT_BLOCKED"?"O servidor bloqueou o redirecionamento antes de disponibilizar o destino.":
       "Não foi possível acessar a UAZAPI a partir do servidor do Next Delivery.";
     throw new UazapiFailure(502,message,code);
   }
   if(response.type==="opaqueredirect"||response.status===0)
     throw new UazapiFailure(502,"A plataforma ocultou o destino do redirecionamento. Nenhuma credencial foi reenviada.","REDIRECT_OPAQUE");
   if(![301,302,303,307,308].includes(response.status))break;
   if(hops===2)
     throw new UazapiFailure(502,"A UAZAPI entrou em um ciclo de redirecionamentos.","REDIRECT_TOO_MANY");
   const location=response.headers?.get?.("location")||"";
   try{
     currentUrl=resolveProviderRedirect(baseUrl,currentUrl,location,method,response.status);
     console.info("nex_uazapi_redirect_canonical",JSON.stringify({method,path,status:response.status,hop:hops+1}));
   }catch(error){
     if(error instanceof UazapiFailure)
       console.warn("nex_uazapi_redirect_rejected",JSON.stringify({method,path,status:response.status,code:error.code}));
     throw error;
   }
 }
 if(response.status===429)throw new UazapiFailure(429,"A UAZAPI está limitando as consultas. Tente novamente em instantes.","RATE_LIMITED");
 if(!response.ok)throw new UazapiFailure(502,
   response.status===401||response.status===403?"Autenticação UAZAPI recusada. Confira o Admin Token deste servidor.":"A UAZAPI não confirmou a operação (HTTP "+response.status+").",
   response.status===401||response.status===403?"AUTH_REJECTED":"PROVIDER_HTTP_"+response.status);
 let payload={};
 try{payload=await response.json();}catch{
  const type=(response.headers?.get?.("content-type")||"").toLowerCase();
  const category=type.includes("application/json")?"JSON_INVALID":type.includes("text/html")?"HTML_RESPONSE":type?"OTHER_FORMAT":"MISSING_CONTENT_TYPE";
  console.warn("nex_uazapi_invalid_response",JSON.stringify({method,path,status:response.status,category}));
  throw new UazapiFailure(502,"A plataforma não retornou JSON válido ao consultar "+path+". Verifique a API do servidor ou tente novamente.","INVALID_RESPONSE");
 }
 // A few UAZAPI deployments return JSON null while no instance webhook exists.
 // Treat it as an EMPTY LIST only for the authenticated, read-only GET /webhook.
 // This never enables replies or writes to the provider: activation still
 // requires POST /webhook, a second GET, and exact configuration verification.
 if(path==="/webhook"&&method==="GET"&&payload===null){
  console.info("nex_uazapi_webhook_unconfigured",JSON.stringify({path,status:response.status,kind:"NULL_LIST"}));
  return [];
 }
 if(!payload||typeof payload!=="object"){
  const kind=payload===null?"NULL":typeof payload==="string"?"STRING":typeof payload==="boolean"?"BOOLEAN":typeof payload==="number"?"NUMBER":"OTHER";
  console.warn("nex_uazapi_invalid_shape",JSON.stringify({method,path,status:response.status,kind}));
  throw new UazapiFailure(502,"A plataforma retornou dados em formato inesperado na rota "+path+".","INVALID_RESPONSE");
 }
 return payload;
}
export function publicConnection(row){
 if(!row)return null;
 const state=plain(row.status,30)||"pending";
 return {instanceName:plain(row.instance_name,160),status:state,
  connected:state==="connected",numberLast4:plain(row.numero_conectado,25).slice(-4),
  lastCheckedAt:plain(row.last_checked_at,100),
  connectedAt:plain(row.connected_at,100),
  lastError:plain(row.last_error,200)};
}

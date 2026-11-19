import {timingSafeEqual} from "node:crypto";

export type UazapiInstance={
 id:string;
 organizationId:string;
 instanceName:string;
 baseUrl:string;
 token:string;
 enabled:boolean;
};

export type InboundMessage={
 organizationId:string;
 instanceId:string;
 incomingId:string;
 contactKey:string;
 text:string;
 sourceTimestamp:number;
 receivedAt:string;
};

export interface InboxStore{
 insert(message:InboundMessage):Promise<"created"|"duplicate">;
}

export type GatewayResponse={
 status:number;
 body:{ok:boolean;queued?:boolean;duplicate?:boolean;ignored?:string;error?:string};
};

type JsonObject=Record<string,unknown>;
const object=(value:unknown):JsonObject|null=>
 value&&typeof value==="object"&&!Array.isArray(value)?value as JsonObject:null;
const string=(value:unknown,max=2048)=>
 typeof value==="string"?value.slice(0,max):"";

export function equalSecret(left:string,right:string):boolean{
 const a=Buffer.from(left||"","utf8"),b=Buffer.from(right||"","utf8");
 return a.length>0&&a.length===b.length&&timingSafeEqual(a,b);
}

export async function acceptUazapiWebhook(
 instance:UazapiInstance|undefined,
 body:unknown,
 store:InboxStore,
 now:()=>number=Date.now
):Promise<GatewayResponse>{
 const data=object(body);
 if(!instance?.enabled||!data||!equalSecret(string(data.token,500),instance.token)||
  (data.instanceName&&data.instanceName!==instance.instanceName))
  return {status:401,body:{ok:false,error:"UNAUTHORIZED"}};
 if(data.EventType!=="messages")
  return {status:202,body:{ok:true,ignored:"NON_MESSAGE_EVENT"}};
 const message=object(data.message);
 if(!message)return {status:202,body:{ok:true,ignored:"UNSUPPORTED_EVENT"}};
 if(message.fromMe===true||message.wasSentByApi===true||message.isGroup===true)
  return {status:202,body:{ok:true,ignored:"OUTBOUND_OR_GROUP"}};
 const incomingId=string(message.messageid||message.id,200);
 const contactKey=string(message.chatid,180);
 const text=string(message.text,1200).trim();
 // A separate media handler will be needed for voice, images and attachments.
 // Never fabricate content or interpret unknown media as a text order.
 if(!incomingId||!/^([0-9]{10,16}@s\.whatsapp\.net|[0-9]+@lid)$/.test(contactKey))
  return {status:422,body:{ok:false,error:"INVALID_MESSAGE"}};
 if(!text)return {status:202,body:{ok:true,ignored:"NON_TEXT_MESSAGE"}};
 const timestamp=Number(message.messageTimestamp);
 const entry:InboundMessage={
  organizationId:instance.organizationId,instanceId:instance.id,
  incomingId,contactKey,text,sourceTimestamp:Number.isFinite(timestamp)?timestamp:now(),
  receivedAt:new Date(now()).toISOString()
 };
 try{
  const outcome=await store.insert(entry);
  return {status:202,body:{ok:true,queued:outcome==="created",duplicate:outcome==="duplicate"}};
 }catch{
  // Do not acknowledge an unpersisted message. The UAZAPI may retry a 503
  // if per-instance retries are configured; operators also reconcile errors.
  return {status:503,body:{ok:false,error:"PERSISTENCE_UNAVAILABLE"}};
 }
}

export type SendResult={
 state:"sent"|"rejected"|"uncertain";
 status?:number;
 retryAfterSeconds?:number;
};
export async function sendUazapiText(
 instance:UazapiInstance,
 number:string,
 text:string,
 opts:{fetchImpl?:typeof fetch;timeoutMs?:number}={}
):Promise<SendResult>{
 const base=new URL(instance.baseUrl);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)
  throw Error("INVALID_UAZAPI_BASE_URL");
 if(!instance.enabled||!instance.token||!number||!text?.trim())
  throw Error("INVALID_SEND_REQUEST");
 const endpoint=new URL("/send/text",base);
 const timeout=AbortSignal.timeout(opts.timeoutMs??12000);
 try{
  const response=await (opts.fetchImpl??fetch)(endpoint,{
   method:"POST",headers:{"content-type":"application/json",token:instance.token},
   body:JSON.stringify({number,text:text.slice(0,3500),linkPreview:false}),
   signal:timeout
  });
  if(response.ok)return {state:"sent",status:response.status};
  if(response.status===429){
   const seconds=Number(response.headers.get("retry-after"));
   return {state:"rejected",status:429,
    ...(Number.isFinite(seconds)&&seconds>0?{retryAfterSeconds:seconds}:{})};
  }
  // 5xx may be emitted after a provider side effect. Never blind-retry.
  return {state:response.status>=500?"uncertain":"rejected",status:response.status};
 }catch{
  // The request may have reached the provider before the network failed.
  return {state:"uncertain"};
 }
}

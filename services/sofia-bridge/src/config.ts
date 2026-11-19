import type {UazapiInstance} from "./gateway.ts";

const instanceId=/^[A-Za-z0-9_-]{2,80}$/;
const orgId=/^[A-Za-z0-9_-]{2,120}$/;
export function readInstances(raw:string|undefined):Map<string,UazapiInstance>{
 if(!raw)throw Error("SOFIA_INSTANCES_JSON_REQUIRED");
 let value:unknown;
 try{value=JSON.parse(raw);}catch{throw Error("SOFIA_INSTANCES_JSON_INVALID");}
 if(!Array.isArray(value)||value.length===0)throw Error("SOFIA_INSTANCES_EMPTY");
 const map=new Map<string,UazapiInstance>();
 for(const item of value){
  if(!item||typeof item!=="object")throw Error("INVALID_INSTANCE");
  const row=item as Record<string,unknown>;
  if(typeof row.id!=="string"||!instanceId.test(row.id)||
   typeof row.organizationId!=="string"||!orgId.test(row.organizationId)||
   typeof row.instanceName!=="string"||!row.instanceName||
   typeof row.baseUrl!=="string"||typeof row.token!=="string"||row.token.length<16||
   row.enabled!==true&&row.enabled!==false)throw Error("INVALID_INSTANCE");
  const url=new URL(row.baseUrl);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)
   throw Error("UNSAFE_INSTANCE_BASE_URL");
  if(map.has(row.id))throw Error("DUPLICATE_INSTANCE");
  map.set(row.id,{id:row.id,organizationId:row.organizationId,
   instanceName:row.instanceName,baseUrl:row.baseUrl,token:row.token,enabled:row.enabled});
 }
 return map;
}

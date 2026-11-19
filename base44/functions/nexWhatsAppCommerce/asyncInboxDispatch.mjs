// Per-message capability for invoking the async inbox worker from a trusted
// entity workflow. A webhook cannot invoke this with arbitrary tenant data.
// The provider token and the server encryption key are never persisted here.
export const ASYNC_DISPATCH_MODE="workflow_test";
export const ASYNC_DISPATCH_MAX_AGE_MS=10*60*1000;
export const ASYNC_DISPATCH_FUTURE_SKEW_MS=30*1000;
const safeString=value=>typeof value==="string"?value:"";
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
const payload=data=>[
 "nextdelivery:sofia:async-inbox:v1",
 safeString(data.organization_id),
 safeString(data.contact_key),
 safeString(data.incoming_id),
 safeString(data.dispatch_connection_id),
 safeString(data.dispatch_issued_at),
 safeString(data.dispatch_nonce)
].join("\n");
const validData=data=>data?.dispatch_mode===ASYNC_DISPATCH_MODE&&
 [data.organization_id,data.contact_key,data.incoming_id,data.dispatch_connection_id,
  data.dispatch_issued_at,data.dispatch_nonce].every(x=>typeof x==="string"&&x.length>0);
const secretKey=async(secret,cryptoApi)=>{
 if(typeof secret!=="string"||secret.length<32||!cryptoApi?.subtle)throw Error("INBOX_DISPATCH_CONFIG_INVALID");
 return cryptoApi.subtle.importKey("raw",new TextEncoder().encode(secret),
  {name:"HMAC",hash:"SHA-256"},false,["sign"]);
};
const mac=async(secret,data,cryptoApi)=>{
 const key=await secretKey(secret,cryptoApi);
 return hex(await cryptoApi.subtle.sign("HMAC",key,new TextEncoder().encode(payload(data))));
};
const equal=(a,b)=>{
 if(typeof a!=="string"||typeof b!=="string"||a.length!==64||b.length!==64)return false;
 let different=0;
 for(let i=0;i<64;i++)different|=a.charCodeAt(i)^b.charCodeAt(i);
 return different===0;
};
export async function issueAsyncDispatch(secret,data,{now=Date.now(),cryptoApi=crypto}={}){
 const nonce=cryptoApi.randomUUID();
 const metadata={
  organization_id:data.organization_id,contact_key:data.contact_key,
  incoming_id:data.incoming_id,dispatch_connection_id:data.dispatch_connection_id,
  dispatch_mode:ASYNC_DISPATCH_MODE,
  dispatch_issued_at:new Date(now).toISOString(),dispatch_nonce:nonce
 };
 if(!validData(metadata))throw Error("INBOX_DISPATCH_INVALID");
 return {...metadata,dispatch_proof:await mac(secret,metadata,cryptoApi)};
}
export async function verifyAsyncDispatch(secret,row,providedProof,connectionId,{
 now=Date.now(),cryptoApi=crypto
}={}){
 if(!validData(row)||row.dispatch_connection_id!==connectionId||!equal(providedProof,row.dispatch_proof))
  return false;
 const issued=Date.parse(row.dispatch_issued_at);
 if(!Number.isFinite(issued)||issued>now+ASYNC_DISPATCH_FUTURE_SKEW_MS||
  now-issued>ASYNC_DISPATCH_MAX_AGE_MS)return false;
 try{
  const expected=await mac(secret,row,cryptoApi);
  return equal(expected,providedProof);
 }catch{return false;}
}

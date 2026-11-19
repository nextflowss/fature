import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {acceptUazapiWebhook,sendUazapiText,equalSecret} from "../services/sofia-bridge/src/gateway.ts";
import {readInstances} from "../services/sofia-bridge/src/config.ts";

const INSTANCE={
 id:"storeA",organizationId:"tenant-A",instanceName:"Delivery-A",
 baseUrl:"https://uazapi.example",token:"uaz-api-instance-token-of-test-A",enabled:true
};
const EVENT={
 EventType:"messages",token:INSTANCE.token,instanceName:INSTANCE.instanceName,
 BaseUrl:"https://malicious.example",
 message:{messageid:"uaz-msg-1",id:"some-other-id",
  chatid:"5511999999999@s.whatsapp.net",text:"Retirada",fromMe:false,
  isGroup:false,messageTimestamp:1788868800000}
};
function fixture(){
 const records=new Map();
 let writes=0;
 const store={insert:async item=>{
  const key=item.instanceId+":"+item.incomingId;
  if(records.has(key))return "duplicate";
  records.set(key,item);writes++;
  return "created";
 }};
 return {store,records,stats:()=>({writes})};
}
test("UAZAPI direta valida token e persiste a mensagem antes de responder 202",async()=>{
 const h=fixture();
 const result=await acceptUazapiWebhook(INSTANCE,EVENT,h.store,()=>1788868801000);
 assert.equal(result.status,202);
 assert.deepEqual(result.body,{ok:true,queued:true,duplicate:false});
 assert.equal(h.records.size,1);
 const entry=h.records.values().next().value;
 assert.equal(entry.organizationId,"tenant-A");
 assert.equal(entry.instanceId,"storeA");
 assert.equal(entry.incomingId,"uaz-msg-1");
 assert.equal(entry.text,"Retirada");
 assert.equal(entry.contactKey,"5511999999999@s.whatsapp.net");
 assert.equal(entry.sourceTimestamp,1788868800000);
 assert.equal("token" in entry,false);
 assert.equal("baseUrl" in entry,false);
});
test("duplicidade por ID de mensagem e instancia nunca gera segundo registro",async()=>{
 const h=fixture();
 assert.equal((await acceptUazapiWebhook(INSTANCE,EVENT,h.store)).body.queued,true);
 const duplicate=await acceptUazapiWebhook(INSTANCE,EVENT,h.store);
 assert.equal(duplicate.status,202);
 assert.deepEqual(duplicate.body,{ok:true,queued:false,duplicate:true});
 assert.deepEqual(h.stats(),{writes:1});
});
test("token errado, instancia falsa e tenant fora da configuracao sao negados",async()=>{
 const h=fixture();
 assert.equal((await acceptUazapiWebhook(INSTANCE,{...EVENT,token:"fake"},h.store)).status,401);
 assert.equal((await acceptUazapiWebhook(INSTANCE,{...EVENT,instanceName:"Other"},h.store)).status,401);
 assert.equal((await acceptUazapiWebhook({...INSTANCE,enabled:false},EVENT,h.store)).status,401);
 assert.equal((await acceptUazapiWebhook(undefined,EVENT,h.store)).status,401);
 assert.equal(equalSecret("same","same"),true);
 assert.equal(equalSecret("same","other"),false);
 assert.equal(equalSecret("",""),false);
 assert.equal(h.stats().writes,0);
});
test("recusa grupo e mensagem propria sem iniciar processamento",async()=>{
 const h=fixture();
 const ignored=[
  {...EVENT,message:{...EVENT.message,fromMe:true}},
  {...EVENT,message:{...EVENT.message,isGroup:true}},
  {...EVENT,message:{...EVENT.message,wasSentByApi:true}},
  {...EVENT,EventType:"connection"},
  {...EVENT,message:{...EVENT.message,text:""}}
 ];
 for(const event of ignored)assert.equal((await acceptUazapiWebhook(INSTANCE,event,h.store)).status,202);
 assert.equal(h.records.size,0);
});
test("payload sem ID ou contato validos nao passa para o banco",async()=>{
 const h=fixture();
 for(const message of [
  {...EVENT.message,messageid:"",id:""},
  {...EVENT.message,chatid:"group@g.us"},
  {...EVENT.message,chatid:"invalid"},
  {...EVENT.message,chatid:"5511999999999@newsletter"}
 ]){
  const r=await acceptUazapiWebhook(INSTANCE,{...EVENT,message},h.store);
  assert.equal(r.status,422);
 }
 assert.equal(h.records.size,0);
});
test("falha no PostgreSQL retorna 503 e nao confirma recebimento falso",async()=>{
 const broken={insert:async()=>{throw Error("database unavailable");}};
 const res=await acceptUazapiWebhook(INSTANCE,EVENT,broken);
 assert.deepEqual(res,{status:503,body:{ok:false,error:"PERSISTENCE_UNAVAILABLE"}});
});
test("suporte multi-tenant nao usa campos de usuario para definir organizacao",async()=>{
 const h=fixture();
 const another={...INSTANCE,id:"storeB",organizationId:"tenant-B",
  token:"uaz-api-instance-token-of-test-B",instanceName:"Delivery-B"};
 const spoof={...EVENT,organization_id:"tenant-B",BaseUrl:"https://attacker.example",
  message:{...EVENT.message,organization_id:"tenant-B"}};
 assert.equal((await acceptUazapiWebhook(INSTANCE,spoof,h.store)).status,202);
 assert.equal((await acceptUazapiWebhook(another,{...EVENT,token:another.token,instanceName:another.instanceName},h.store)).status,202);
 assert.deepEqual([...h.records.values()].map(x=>x.organizationId),["tenant-A","tenant-B"]);
});
test("envio de texto chama UAZAPI diretamente por HTTPS e header token",async()=>{
 let req;
 const mock=async(url,options)=>{
  req={url:String(url),options};
  return {ok:true,status:200,headers:new Headers()};
 };
 const r=await sendUazapiText(INSTANCE,"5511987654321","Mensagem de teste",{fetchImpl:mock});
 assert.deepEqual(r,{state:"sent",status:200});
 assert.equal(req.url,"https://uazapi.example/send/text");
 assert.equal(req.options.method,"POST");
 assert.equal(req.options.headers.token,INSTANCE.token);
 assert.deepEqual(JSON.parse(req.options.body),{number:"5511987654321",text:"Mensagem de teste",linkPreview:false});
});
test("timeout, rede e erro 5xx retornam incerto sem reenviar automaticamente",async()=>{
 let attempts=0;
 const fails=async()=>{attempts++;throw Error("network timeout");};
 assert.deepEqual(await sendUazapiText(INSTANCE,"5511987654321","Oi",{fetchImpl:fails}),{state:"uncertain"});
 assert.equal(attempts,1);
 const serverFail=async()=>({ok:false,status:503,headers:new Headers()});
 assert.deepEqual(await sendUazapiText(INSTANCE,"5511987654321","Oi",{fetchImpl:serverFail}),{state:"uncertain",status:503});
});
test("429 e 400 sao recusas explicitas e propagam limite sem reenvio automatico",async()=>{
 const rate=async()=>({ok:false,status:429,headers:new Headers({"retry-after":"3"})});
 const bad=async()=>({ok:false,status:400,headers:new Headers()});
 assert.deepEqual(await sendUazapiText(INSTANCE,"5511987654321","Oi",{fetchImpl:rate}),{state:"rejected",status:429,retryAfterSeconds:3});
 assert.deepEqual(await sendUazapiText(INSTANCE,"5511987654321","Oi",{fetchImpl:bad}),{state:"rejected",status:400});
});
test("configuracao rejeita instancias duplicadas, URL HTTP e falta de credencial",()=>{
 const json=(arr)=>JSON.stringify(arr);
 const a={...INSTANCE};
 assert.equal(readInstances(json([a])).get("storeA").organizationId,"tenant-A");
 assert.throws(()=>readInstances(json([a,a])),/DUPLICATE_INSTANCE/);
 assert.throws(()=>readInstances(json([{...a,baseUrl:"http://localhost:8080"}])),/UNSAFE_INSTANCE_BASE_URL/);
 assert.throws(()=>readInstances(json([{...a,token:"x"}])),/INVALID_INSTANCE/);
 assert.throws(()=>readInstances("notjson"),/SOFIA_INSTANCES_JSON_INVALID/);
 assert.throws(()=>readInstances(undefined),/SOFIA_INSTANCES_JSON_REQUIRED/);
});
test("separacao arquitetural impede importacao do Base44 nos modulos do gateway",()=>{
 const files=[
  "services/sofia-bridge/src/gateway.ts","services/sofia-bridge/src/server.ts",
  "services/sofia-bridge/src/config.ts","services/sofia-bridge/src/postgres.ts"
 ];
 for(const file of files){
  const source=fs.readFileSync(file,"utf8");
  assert.doesNotMatch(source,/@base44\/sdk|base44\.integrations|base44\.functions|invoke_backend_function|Base44\.integrations/);
 }
 const sql=fs.readFileSync("services/sofia-bridge/sql/001_inbox.sql","utf8");
 assert.match(sql,/UNIQUE\(instance_id,incoming_id\)/);
 assert.match(sql,/status TEXT NOT NULL DEFAULT 'pending'/);
});

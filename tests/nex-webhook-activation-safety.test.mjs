import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  UazapiFailure,phoneInternational,sameWhatsAppNumber,providerJson
} from "../base44/functions/manageNexWhatsApp/uazapi-connection.mjs";

const read=path=>fs.readFileSync(path,"utf8");

test("nono dígito brasileiro não permite usar a própria linha da loja como telefone de teste",()=>{
  assert.equal(phoneInternational("98988153492"),"5598988153492");
  assert.equal(sameWhatsAppNumber("559888153492","5598988153492"),true);
  assert.equal(sameWhatsAppNumber("5598988153492","559888153492"),true);
  assert.equal(sameWhatsAppNumber("559888153492","559888153492"),true);
  assert.equal(sameWhatsAppNumber("559888153492","559891733625"),false);
  assert.equal(sameWhatsAppNumber("559888153492","559888153493"),false);
  assert.equal(sameWhatsAppNumber("","559888153492"),false);
});

test("requisição segura usa Accept JSON e aceita array UAZAPI conforme documentação",async()=>{
  let headers;
  const result=await providerJson(async(_,init)=>{
    headers=init.headers;
    return new Response("[]",{status:200,headers:{"content-type":"application/json"}});
  },"https://servidor.example","/webhook",{method:"GET",token:"token-test"});
  assert.deepEqual(result,[]);
  assert.equal(headers.accept,"application/json");
  assert.equal(headers.token,"token-test");
});

test("resposta HTML da UAZAPI continua bloqueando ativação, sem expor corpo ou segredos",async()=>{
  const secret="token-super-secreto";
  await assert.rejects(
    ()=>providerJson(async()=>new Response("<html>private-key=secret</html>",{
      status:200,headers:{"content-type":"text/html"}
    }),"https://servidor.example","/webhook",{method:"GET",token:secret}),
    e=>e instanceof UazapiFailure&&e.code==="INVALID_RESPONSE"&&
      e.status===502&&!e.message.includes("private-key")&&!e.message.includes(secret)
  );
});

test("estado do webhook mantém a identidade correta mesmo com erro externo e não autoriza produção",()=>{
  const file=read("base44/functions/manageNexWhatsApp/entry.ts");
  assert.match(file,/if\(op!=="webhook_state"\)throw error/);
  assert.match(file,/ready:false,profileReady,paymentsReady:readiness\.payments/);
  assert.match(file,/serviceMode,tested,canGoLive:false,checkErrorCode:code/);
  assert.match(file,/if\(sameWhatsAppNumber\(testPhone,conn\.numero_conectado\)\)/);
  assert.match(file,/TEST_PHONE_IS_STORE/);
  assert.match(file,/if\(!webhookReady\|\|!tested\|\|!readiness\.ready\)/);
});

test("painel deixa de acusar personalidade não cadastrada quando o webhook falha",()=>{
  const file=read("src/components/delivery/nex/WhatsAppAutomationPanel.jsx");
  assert.match(file,/details\?\.profileReady===false/);
  assert.match(file,/Boolean\(details\?\.checkErrorCode\)/);
  assert.ok(file.includes("if(!/^55\\d{10,11}$/.test(digits))"));
  assert.match(file,/Verificar novamente/);
});

test("GET /webhook com JSON null significa lista vazia da instância sem webhook",async()=>{
 let calls=0;
 const list=await providerJson(async(_url,init)=>{
  calls++;
  assert.equal(init.method,"GET");
  return new Response("null",{status:200,headers:{"content-type":"application/json"}});
 },"https://servidor.example","/webhook",{method:"GET",token:"token-test"});
 assert.deepEqual(list,[]);
 assert.equal(calls,1);
});

test("JSON null em outros endpoints ou operações jamais autoriza configuração",async()=>{
 const mock=async()=>new Response("null",{status:200,headers:{"content-type":"application/json"}});
 for(const [path,params] of [
  ["/instance/status",{method:"GET",token:"token-test"}],
  ["/webhook",{method:"POST",token:"token-test",body:{action:"add"}}],
  ["/webhook/errors",{method:"GET",token:"token-test"}]
 ]){
  await assert.rejects(()=>providerJson(mock,"https://servidor.example",path,params),
    e=>e instanceof UazapiFailure&&e.code==="INVALID_RESPONSE");
 }
});

test("GET /webhook continua rejeitando JSON string, booleano e HTML como resposta inválida",async()=>{
 for(const body of ['"[]"',"true",'<html>maintenance</html>']){
  const type=body.startsWith("<")?"text/html":"application/json";
  await assert.rejects(()=>providerJson(async()=>new Response(body,{status:200,headers:{"content-type":type}}),
   "https://servidor.example","/webhook",{method:"GET",token:"token-test"}),
   e=>e instanceof UazapiFailure&&e.code==="INVALID_RESPONSE");
 }
});

test("modo teste só é gravado depois que o GET posterior valida o webhook configurado",()=>{
 const code=read("base44/functions/manageNexWhatsApp/entry.ts");
 const post=code.indexOf('await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"POST"');
 const recheck=code.indexOf('const after=await providerJson(fetch,cfg.baseUrl,"/webhook",{method:"GET"');
 const gate=code.indexOf("if(!verifiedWebhook(matched))");
 const update=code.indexOf('await update({automation_mode:"test"');
 assert.ok(post>=0&&recheck>post&&gate>recheck&&update>gate);
 assert.match(code,/WEBHOOK_NOT_VERIFIED/);
 assert.match(code,/if\(op==="enable_live"\)/);
});

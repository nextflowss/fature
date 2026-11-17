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

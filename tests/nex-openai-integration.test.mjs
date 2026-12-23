import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {requestOpenAI,NexOpenAIError,hasApiKey,configuredModel,extractResponseText,safeHistory,providerError,safeTransportDiagnostic} from "../base44/functions/previewNex/openaiClient.mjs";
import {nexBusinessContext,instructionsForNex} from "../base44/functions/previewNex/openaiPrompt.mjs";

const read = path=>fs.readFileSync(path,"utf8");
const testKey="sk-test012345678901234567890123456789";
const response=(txt="Olá, como posso ajudar?",extra={})=>({ok:true,status:200,json:async()=>({
 status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:txt}]}],
 usage:{input_tokens:100,output_tokens:35},...extra
})});

test("chave OpenAI é obtida de segredo da Base44 e nunca é retornada, copiada para front ou persistida",()=>{
 const source=read("base44/functions/previewNex/entry.ts");
 const ui=read("src/components/delivery/nex/NexOpenAIStatus.jsx");
 assert.match(source,/Deno\.env\.get\("NEXTDELIVERY_OPENAI_API_KEY"\)/);
 assert.match(source,/if\(action==="provider_status"\)/);
 assert.match(source,/configured:hasApiKey\(key\(\)\)/);
 assert.doesNotMatch(source,/return Response\.json\(\{[^}]*key:/);
 assert.doesNotMatch(ui,/sk-[A-Za-z0-9]{20}/);
 assert.doesNotMatch(ui,/fetch\(["']https:\/\/api\.openai/);
 assert.doesNotMatch(source,/\.entities\.(?:NexProfile|OpenAIKey)\.create\(\{[^\n]*key/);
});

test("ausência de segredo falha com orientação, sem chamar OpenAI",async()=>{
 let called=0;
 await assert.rejects(
  requestOpenAI({key:"",instructions:"Seja breve",message:"Oi",fetchImpl:async()=>{called++;return response();}}),
  e=>e instanceof NexOpenAIError&&e.code==="OPENAI_NOT_CONFIGURED"&&e.message.includes("NEXTDELIVERY_OPENAI_API_KEY")
 );
 assert.equal(called,0);
 assert.equal(hasApiKey("sk-test01234567890123"),true);
 assert.equal(hasApiKey("admin-key"),false);
 assert.equal(configuredModel(""),"gpt-4.1-mini");
 assert.equal(configuredModel("invalid model with spaces"),"gpt-4.1-mini");
});

test("Responses API envia chave somente em Authorization, história curta, e não persiste resposta na OpenAI",async()=>{
 let url,init;
 const r=await requestOpenAI({
  key:testKey,model:"gpt-4.1-mini",
  instructions:"Você é Lia, assistente virtual.",
  history:[{role:"customer",text:"Oi"},{role:"assistant",text:"Olá"},{role:"customer",text:"Quero salgado"}],
  message:"Quanto custa?",
  fetchImpl:async(endpoint,params)=>{url=endpoint;init=params;return response("R$ 17,00") }
 });
 assert.equal(url,"https://api.openai.com/v1/responses");
 assert.equal(init.method,"POST");
 assert.equal(init.headers.authorization,"Bearer "+testKey);
 // The hosted backend runtime rejects redirect:"error" with a TypeError, so the
 // transport must request manual handling instead of failing every request.
 assert.equal(init.redirect,"manual");
 const body=JSON.parse(init.body);
 assert.equal(body.model,"gpt-4.1-mini");
 assert.equal(body.instructions,"Você é Lia, assistente virtual.");
 assert.equal(body.input.at(-1).content,"Quanto custa?");
 assert.equal(body.input[0].role,"user");
 assert.equal(body.store,false);
 assert.ok(body.max_output_tokens<=700);
 assert.equal(r.text,"R$ 17,00");
 assert.deepEqual(r.usage,{input_tokens:100,output_tokens:35});
});
test("leitura de output_text funciona mesmo com ferramentas e mensagens múltiplas",()=>{
 assert.equal(extractResponseText({output:[{type:"reasoning"},{type:"message",content:[{type:"output_text",text:"Linha 1"},{type:"refusal",text:"ignorar"}]},
  {type:"message",content:[{type:"output_text",text:"Linha 2"}]}]}),"Linha 1\nLinha 2");
 assert.equal(extractResponseText({output:[]}),"");
 assert.equal(safeHistory([{role:"system",text:"não autorizado"},{role:"customer",text:"olá"},{role:"assistant",text:"oi"}]).length,2);
});
test("erros de credencial, limite financeiro, taxa de chamadas, modelo e rede são distintos e sanitizados",async()=>{
 const scenarios=[
  [401,"","OPENAI_AUTH"],
  [403,"","OPENAI_AUTH"],
  [429,"insufficient_quota","OPENAI_BILLING"],
  [429,"rate_limit_exceeded","OPENAI_RATE_LIMIT"],
  [404,"model_not_found","OPENAI_MODEL"],
  [500,"","OPENAI_SERVICE"]
 ];
 for(const [status,code,expected] of scenarios){
  await assert.rejects(()=>requestOpenAI({key:testKey,instructions:"S",message:"M",fetchImpl:async()=>({
   ok:false,status,text:async()=>JSON.stringify({error:{code,message:"token-secret-sensitive"}})
  })}),e=>e.code===expected&&!e.message.includes("sensitive"));
 }
 assert.equal(providerError(429,"insufficient_quota").code,"OPENAI_BILLING");
 await assert.rejects(()=>requestOpenAI({key:testKey,instructions:"x",message:"y",fetchImpl:async()=>{throw new Error("secret 123")}}),
  e=>e.code==="OPENAI_NETWORK"&&!e.message.includes("secret"));
});
test("resposta incompleta ou vazia é tratada como falha, sem resposta inventada",async()=>{
 await assert.rejects(()=>requestOpenAI({
  key:testKey,instructions:"x",message:"y",
  fetchImpl:async()=>response("",{status:"incomplete"})
 }),e=>e.code==="OPENAI_INCOMPLETE");
 await assert.rejects(()=>requestOpenAI({
  key:testKey,instructions:"x",message:"y",
  fetchImpl:async()=>response("")
 }),e=>e.code==="OPENAI_EMPTY");
});

const fixture=()=>({
 store:{display_name:"Dgustar VG",delivery_fee_mode:"fixed",delivery_fee_default:null,payment_methods:[],accept_delivery:true,accept_pickup:true},
 products:[{id:"p1",name:"Salgado de frango",price:8.5,active:true,available:true,sort_order:1},
 {id:"p2",name:"Pudim",price:12,active:true,available:false,sort_order:2}],
 groups:[{id:"g1",name:"Sabores",product_ids:["p1"],active:true,min_select:1,max_select:1,
 options:[{id:"o2",name:"Queijo",price:2,active:true,sort_order:2},{id:"o1",name:"Frango",price:0,active:true,sort_order:1}]}],
 zones:[],rules:[{active:true,text:"Responda de forma simples."}]
});
test("prompt inclui preços reais, complementos ordenados, regra do dono e informação de taxa ausente",()=>{
 const f=fixture(),context=nexBusinessContext(f);
 assert.equal(context.store,"Dgustar VG");
 assert.equal(context.catalog.length,1);
 assert.equal(context.catalog[0].name,"Salgado de frango");
 assert.equal(context.catalog[0].price,"R$\u00a08,50");
 assert.deepEqual(context.catalog[0].complements[0].options.map(o=>o.name),["Frango","Queijo"]);
 assert.equal(context.paymentMethods.length,0);
 assert.equal(context.deliveryFee.value,null);
 const prompt=instructionsForNex({display_name:"So",tone:"natural",short_replies:true,use_emojis:false},context);
 assert.match(prompt,/assistente virtual/);
 assert.match(prompt,/não execute pedidos/);
 assert.match(prompt,/taxa de entrega ausente/);
 assert.match(prompt,/Nunca invente produtos/);
 assert.match(prompt,/Dgustar VG/);
 assert.match(prompt,/Responda de forma simples/);
 assert.match(prompt,/Não use emojis/);
 assert.doesNotMatch(prompt,/Pudim/);
});
test("UI avisa quando falta chave, orienta Base44 Segredos e mantém a mensagem caso API falhe",()=>{
 const status=read("src/components/delivery/nex/NexOpenAIStatus.jsx");
 const panel=read("src/components/delivery/nex/NexPanel.jsx");
 const integrations=read("src/components/delivery/IntegrationsWorkspace.jsx");
 assert.match(status,/NEXTDELIVERY_OPENAI_API_KEY/);
 assert.match(status,/provider_status/);
 assert.match(status,/provider_test/);
 assert.match(status,/Testar conexão/);
 assert.match(integrations,/integration-tab-openai/);
 assert.match(integrations,/<NexOpenAIStatus organizationId=\{organizationId\}/);
 assert.doesNotMatch(panel,/<NexOpenAIStatus/);
 assert.match(panel,/Configurações → Integrações/);
 assert.match(panel,/setDraft\(message\);toast\.error/);
});
test("preview mantém RLS por empresa e não escreve pedidos nem chama a UAZAPI",()=>{
 const source=read("base44/functions/previewNex/entry.ts");
 assert.match(source,/ownerAuthorized\(base44,user,org\)/);
 for (const e of ["StoreProfile","Product","ComplementGroup","DeliveryZone","ProductCategory"])
  assert.match(source,new RegExp(e+"\\.filter\\(\\{organization_id:org"));
 assert.match(source,/role:"assistant",text:answer,request_id:requestId/);
 assert.match(source,/action==="provider_status"/);
 assert.match(source,/action==="provider_test"/);
 assert.doesNotMatch(source,/NativeOrder\.create|\/send\/text|createNativeOrder/);
 assert.doesNotMatch(source,/InvokeLLM/);
});

test("OpenAI: a chave do segredo é normalizada antes de criar o cabeçalho HTTP",async()=>{
 let authorization="";
 const res=await requestOpenAI({
  key:" \n"+testKey+" \n",instructions:"Seja objetivo.",message:"Oi",
  fetchImpl:async(_,init)=>{
   authorization=init.headers.authorization;
   assert.ok(init.signal instanceof AbortSignal);
   assert.equal(init.signal.aborted,false);
   return response("Olá");
  }
 });
 assert.equal(authorization,"Bearer "+testKey);
 assert.equal(res.text,"Olá");
});

test("OpenAI: timeout usa AbortController sem exigir AbortSignal.timeout",()=>{
 const source=read("base44/functions/previewNex/openaiClient.mjs");
 assert.match(source,/const controller=new AbortController\(\)/);
 assert.match(source,/const timer=setTimeout\(\(\)=>controller\.abort\(\),18000\)/);
 assert.match(source,/clearTimeout\(timer\)/);
 assert.doesNotMatch(source,/AbortSignal\.timeout\(/);
});

test("OpenAI: os diagnósticos técnicos são classificados sem revelar detalhes da exceção",()=>{
 const dns={name:"TypeError",cause:{code:"ENOTFOUND"},message:"SECRET_DO_USUARIO"};
 const tls={name:"TypeError",cause:{code:"CERT_HAS_EXPIRED"},message:"PRIVATE"};
 const header={name:"TypeError",message:"Header invalid character: PRIVATE"};
 assert.equal(safeTransportDiagnostic(dns),"DNS");
 assert.equal(safeTransportDiagnostic(tls),"TLS");
 assert.equal(safeTransportDiagnostic(header),"INVALID_HEADER");
 assert.equal(safeTransportDiagnostic(new Error("SECRET_DO_USUARIO")),"UNCLASSIFIED");
 const diagnostics=[dns,tls,header].map(safeTransportDiagnostic).join("|");
 assert.doesNotMatch(diagnostics,/SECRET_DO_USUARIO|PRIVATE/);
});

test("OpenAI: falha de rede preserva categoria segura e não expõe segredo",async()=>{
 await assert.rejects(
  requestOpenAI({key:testKey,instructions:"Seja breve",message:"Oi",
   fetchImpl:async()=>{const e=new TypeError("Failed to fetch; PRIVATE_KEY");e.cause={code:"EAI_AGAIN"};throw e;}}),
  error=>error instanceof NexOpenAIError && error.code==="OPENAI_NETWORK"
    && error.diagnostic==="DNS" && !error.message.includes("PRIVATE_KEY")
 );
 const backend=read("base44/functions/previewNex/entry.ts");
 assert.match(backend,/diagnostic:e\.diagnostic\|\|"NONE"/);
 assert.match(backend,/return fail\(error instanceof NexOpenAIError\?error.message:/);
});
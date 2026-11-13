import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {connectionUiMessage} from "../src/components/delivery/nex/connectionUiText.mjs";

const read=p=>fs.readFileSync(p,"utf8");

test("rótulos técnicos não aparecem no painel de Integrações do Next Delivery",()=>{
 const nav=read("src/components/delivery/IntegrationsWorkspace.jsx");
 const wa=read("src/components/delivery/nex/NexWhatsAppPanel.jsx");
 const automation=read("src/components/delivery/nex/WhatsAppAutomationPanel.jsx");
 const ai=read("src/components/delivery/nex/NexOpenAIStatus.jsx");
 for(const [name,source] of [["integrações",nav],["WhatsApp",wa],["automação",automation],["OpenAI",ai]]){
  assert.doesNotMatch(source,/\bUAZAPI\b/i, name+" não deve exibir o nome do fornecedor de conexão");
  assert.doesNotMatch(source,/\bBase44\b/i, name+" não deve exibir marca do construtor");
 }
 assert.match(nav,/<MessageCircle[^>]+\/>WhatsApp/);
 assert.match(wa,/>WhatsApp<\/p>/);
 assert.match(wa,/Diagnóstico da conexão:/);
 assert.match(wa,/Verificar conexão/);
 assert.match(wa,/connectionUiMessage\(diagnostics.message\)/);
 assert.match(wa,/connectionUiMessage\(data.warning\)/);
 assert.match(automation,/connectionUiMessage/);
 assert.doesNotMatch(ai,/https:\/\/app\.base44\.com/);
 assert.doesNotMatch(ai,/Abrir Base44/);
 assert.match(ai,/NEXTDELIVERY_OPENAI_API_KEY/);
});

test("mensagens retornadas pelo provedor são neutras sem alterar campos ou códigos de API",()=>{
 assert.equal(connectionUiMessage("A UAZAPI não confirmou a operação."),"A plataforma de conexão não confirmou a operação.");
 assert.equal(connectionUiMessage("Servidor da UAZAPI sem resposta."),"Servidor da plataforma de conexão sem resposta.");
 assert.equal(connectionUiMessage("Acesse Base44."),"Acesse Next Delivery.");
 assert.equal(connectionUiMessage("WhatsApp conectado."),"WhatsApp conectado.");
});

test("login e gestão de usuários não exibem marca da infraestrutura",()=>{
 const login=read("src/pages/Login.jsx");
 const users=read("src/components/delivery/users/TenantUsersPanel.jsx");
 assert.doesNotMatch(login,/\bBase44\b/i);
 assert.doesNotMatch(users,/\bBase44\b/i);
});

test("erro de conexão OpenAI ganha categoria segura para suporte, sem mostrar credenciais",()=>{
 const fn=read("base44/functions/previewNex/entry.ts");
 const ui=read("src/components/delivery/nex/NexOpenAIStatus.jsx");
 assert.match(fn,/console\.warn\("nex_openai_test_failed",e.code\)/);
 assert.match(fn,/code:e.code/);
 assert.match(ui,/code==="OPENAI_NETWORK"/);
 assert.doesNotMatch(ui,/authorization:\s*"Bearer/);
 assert.doesNotMatch(fn,/console\.(?:error|warn)\([^;]*\bkey\(\)/);
});

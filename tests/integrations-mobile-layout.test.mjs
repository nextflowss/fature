import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=p=>fs.readFileSync(p,"utf8");

test("WhatsApp ficou somente em Integrações, sem aba de conexão no Nex IA",()=>{
  const integrations=read("src/components/delivery/IntegrationsWorkspace.jsx");
  const nex=read("src/components/delivery/nex/NexPanel.jsx");
  assert.match(integrations,/integration-tab-whatsapp/);
  assert.match(integrations,/WhatsApp/);
  assert.match(integrations,/<NexWhatsAppPanel key=\{organizationId\}/);
  assert.match(integrations,/\[activeTab,setActiveTab\]=useState\("whatsapp"\)/);
  assert.doesNotMatch(nex,/import NexWhatsAppPanel/);
  assert.doesNotMatch(nex,/tab==="whatsapp"/);
  assert.doesNotMatch(nex,/\["whatsapp","WhatsApp"\]/);
  assert.match(nex,/\["learning","Aprendizado"\]/);
  assert.match(nex,/\["preview","Testar atendimento"\]/);
});

test("Integrações oferece apenas WhatsApp e OpenAI",()=>{
 const source=read("src/components/delivery/IntegrationsWorkspace.jsx");
 assert.match(source,/integration-tab-whatsapp/);
 assert.match(source,/integration-tab-openai/);
 assert.doesNotMatch(source,/instadelivery|renderInstaDelivery/i);
 assert.equal(fs.existsSync("src/components/delivery/IntegrationPanel.jsx"),false);
 assert.equal(fs.existsSync("src/components/delivery/IntegrationSetup.jsx"),false);
});

test("O painel WhatsApp é por empresa e exige permissão antes de montar",()=>{
  const source=read("src/components/delivery/IntegrationsWorkspace.jsx");
  assert.match(source,/useTenantPermissions\(organizationId,currentUser\)/);
  assert.match(source,/permissions\.can_edit_store===true/);
  assert.match(source,/Somente o proprietário/);
  assert.match(source,/key=\{organizationId\}/);
  const backend=read("base44/functions/manageNexWhatsApp/entry.ts");
  assert.match(backend,/ownerAuthorized\(b44,user,org\)/);
  assert.match(backend,/NexWhatsAppConnection\.filter\(\{organization_id:org,active:true\}/);
});

test("Integrações e OpenAI ficam dentro de Configurações, com acesso condicionado",()=>{
 const dashboard=read("src/pages/Dashboard.jsx");
 const store=read("src/components/delivery/StorePanel.jsx");
 const source=read("src/components/delivery/IntegrationsWorkspace.jsx");
 assert.match(dashboard,/store: \(\) => <SettingsErrorBoundary/);
 assert.doesNotMatch(dashboard,/\{ id: "integration"/);
 assert.match(store,/\["integrations","Integrações"\]/);
 assert.match(store,/activeTab==="integrations"/);
 assert.match(store,/<IntegrationsWorkspace key=\{selectedOrganization\}/);
 assert.match(source,/agentActive&&<button[^\n]*id="integration-tab-openai"/);
});

test("Sistema de design mobile-first usa abas de scroll interno sem rolagem da página",()=>{
  const css=read("src/index.css");
  assert.match(css,/\.nd-tabs\s*\{/);
  assert.match(css,/overflow-x: auto/);
  assert.match(css,/\.nd-tabs::-webkit-scrollbar/);
  assert.match(css,/\.nd-tab--active/);
  assert.match(css,/min-height: 2\.75rem/);
  assert.match(css,/\.nd-page/);
  const settings=read("src/components/delivery/StorePanel.jsx");
  assert.match(settings,/aria-label="Seções das configurações" className="nd-tabs"/);
  const nex=read("src/components/delivery/nex/NexPanel.jsx");
  assert.match(nex,/aria-label="Seções do Nex" className="nd-tabs"/);
});

test("No celular os formulários deixam de forçar 2 colunas",()=>{
  const settings=read("src/components/delivery/StorePanel.jsx");
  assert.match(settings,/grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2/);
  assert.match(settings,/sm:col-span-2/);
  assert.doesNotMatch(settings,/className="grid grid-cols-2 gap-3/);
});

test("Input no iPhone evita zoom de foco, sem desativar zoom manual",()=>{
  const css=read("src/index.css");
  assert.match(css,/@media \(max-width: 767px\)[\s\S]*?font-size: 16px !important/);
  assert.doesNotMatch(css,/body\s*\{\s*touch-action:\s*pan-y/);
  const html=read("index.html");
  assert.match(html,/width=device-width, initial-scale=1, viewport-fit=cover/);
  assert.doesNotMatch(html,/user-scalable=no/);
});

test("Cabeçalho e busca do Dashboard ficam compactos no celular",()=>{
  const dashboard=read("src/pages/Dashboard.jsx");
  const search=read("src/components/delivery/QuickNavSearch.jsx");
  assert.match(dashboard,/nd-safe-top sticky top-0/);
  assert.match(dashboard,/max-w-\[1500px\] p-3 sm:p-5 lg:p-6/);
  assert.match(dashboard,/w-\[min\(86vw,18rem\)\]/);
  assert.match(dashboard,/aria-label="Empresa em suporte \(celular\)"/);
  assert.match(search,/sm:hidden/);
  assert.match(search,/aria-label="Pesquisar páginas no celular"/);
  assert.match(search,/absolute -right-10 top-full/);
  assert.match(search,/sm:right-0/);
  assert.doesNotMatch(search,/w-\[min\(65vw,230px\)\]/);
});

test("QR Code adapta o tamanho disponível sem extrapolar a largura no celular",()=>{
  const ui=read("src/components/delivery/nex/NexWhatsAppPanel.jsx");
  assert.match(ui,/max-w-\[240px\]/);
  assert.match(ui,/max-w-full/);
  assert.match(ui,/grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3/);
  assert.match(ui,/min-h-11/);
  assert.match(ui,/QRCodeSVG/);
});

test("Chats do Nex usam altura reduzida em telas pequenas, sem apagar conversas",()=>{
  const ui=read("src/components/delivery/nex/NexPanel.jsx");
  assert.match(ui,/min-h-\[390px\]/);
  assert.match(ui,/sm:min-h-\[520px\]/);
  assert.match(ui,/min-h-\[410px\]/);
  assert.match(ui,/sm:min-h-\[540px\]/);
  assert.match(ui,/LearningPanel/);
  assert.match(ui,/PreviewPanel/);
});

test("Rotas e funções financeiras não foram alteradas pela mudança de layout",()=>{
  const app=read("src/App.jsx");
  assert.match(app,/<Route path="\/entrar"/);
  assert.match(app,/<Route path="\/:slug\/mesa"/);
  assert.match(app,/<Route path="\/:slug"/);
  const dashboard=read("src/pages/Dashboard.jsx");
  for(const p of ["orders:","pos:","finance:","products:","stock:","pos_report:"]){
    assert.ok(dashboard.includes(p),"Missing existing section "+p);
  }
});

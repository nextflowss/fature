import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(path,"utf8");

test("Configurações é componente React estável e não uma função com hooks chamada dentro do Dashboard",()=>{
  const dashboard=read("src/pages/Dashboard.jsx");
  const settings=read("src/components/delivery/StorePanel.jsx");
  assert.match(dashboard,/const StorePanel = lazy\(sectionModules\.store\)/);
  assert.match(dashboard,/store:\(\)=>import\("@\/components\/delivery\/StorePanel"\)/);
  assert.match(dashboard,/<Suspense fallback=\{<Loading \/>\}>/);
  assert.match(settings,/export default function StorePanel\(\{ selectedOrganization, currentUser, agentActive=false \}\)/);
  assert.doesNotMatch(settings,/export function createStorePanel/);
  assert.doesNotMatch(dashboard,/createStorePanel/);
  assert.doesNotMatch(dashboard,/store:\s*StorePanel\s*[,}]/);
  assert.match(dashboard,/store:\s*\(\)\s*=>\s*<SettingsErrorBoundary[^>]*>\s*<StorePanel/);
  assert.match(settings,/const \{permissions\}=useTenantPermissions\(/);
});

test("Renderização de Configurações isolada com recuperação sem tela branca",()=>{
  const dashboard=read("src/pages/Dashboard.jsx");
  const boundary=read("src/components/delivery/store/SettingsErrorBoundary.jsx");
  assert.match(dashboard,/SettingsErrorBoundary key=\{selectedOrganization\}/);
  assert.match(boundary,/getDerivedStateFromError\(/);
  assert.match(boundary,/componentDidCatch\(/);
  assert.match(boundary,/Tentar novamente/);
  assert.match(boundary,/Não foi possível exibir as configurações/);
});

test("Abas e regras anteriores são preservadas durante o reparo",()=>{
  const settings=read("src/components/delivery/StorePanel.jsx");
  for(const label of ["Gerais","Usuários","Taxas de entrega","Design do cardápio","Funcionamento"]){
    assert.ok(settings.includes('"'+label+'"'));
  }
  for(const component of ["GeneralSettingsFlagsPanel","TenantUsersPanel","DeliveryZonesPanel","StorefrontDesignPanel","OnlineChannelControl"]){
    assert.ok(settings.includes("<"+component+" "));
  }
});

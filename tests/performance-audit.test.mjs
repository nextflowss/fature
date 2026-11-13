import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {QueryClient} from "@tanstack/react-query";
import {activeSubscriptions,getClientNetworkHints,needsCoreData,sectionDataKey,shouldWarmSection} from "../src/components/delivery/performance/sectionLoadModel.mjs";
import {prefetchSectionData} from "../src/components/delivery/performance/prefetchSectionData.mjs";
const read=p=>fs.readFileSync(p,"utf8");

test("cada tela operacional independente deixa de depender de toda a base histórica",()=>{
 for(const page of ["pos","pos_report","store","products","nex","kitchen","analytics"])
   assert.equal(needsCoreData(page),false,page);
 assert.equal(needsCoreData("orders",false),false);
 assert.equal(needsCoreData("orders",true),true);
 for(const page of ["overview","finance","goals","integration"])
   assert.equal(needsCoreData(page),true,page);
});

test("assinar somente entidades relevantes por seção evita 11 inscrições globais",()=>{
 for(const page of ["pos","store","products","nex","kitchen","pos_report"])
   assert.deepEqual(activeSubscriptions(page),[]);
 assert.deepEqual(activeSubscriptions("orders",false),[],"o painel operacional tem seus próprios eventos");
 assert.ok(activeSubscriptions("orders",true).includes("OrderPayment"));
 assert.ok(activeSubscriptions("finance").includes("Payable"));
 assert.ok(activeSubscriptions("overview").includes("OrderStateSnapshot"));
 assert.deepEqual(activeSubscriptions("analytics"),["InstaOrder"]);
 assert.ok(activeSubscriptions("integration").includes("IntegrationCredential"));
 for(const page of ["overview","finance","goals","integration","analytics"])
   assert.ok(activeSubscriptions(page).length<=8);
});

test("cache de empresas e períodos usa chaves diferentes (sem exibir dados de outro tenant)",()=>{
 assert.notDeepEqual(sectionDataKey("loja-a","finance",{start:"2026-11-01"}),
   sectionDataKey("loja-b","finance",{start:"2026-11-01"}));
 assert.notDeepEqual(sectionDataKey("loja-a","finance",{start:"2026-11-01"}),
   sectionDataKey("loja-a","finance",{start:"2026-11-02"}));
 assert.notDeepEqual(sectionDataKey("loja-a","orders",{}),sectionDataKey("loja-a","finance",{}));
});

test("Safari sem API de rede mantém compatibilidade e conexão lenta evita especulação",()=>{
 assert.deepEqual(getClientNetworkHints({onLine:true}),{online:true,saveData:false,effectiveType:""});
 assert.deepEqual(getClientNetworkHints({onLine:false,connection:{saveData:true,effectiveType:"2g"}}),{online:false,saveData:true,effectiveType:"2g"});
});

test("preload de baixa prioridade não inicia em tela escondida, offline nem modo economia",()=>{
 const regular={organizationId:"loja-a",ready:true,visible:true,online:true,saveData:false,effectiveType:"4g"};
 assert.equal(shouldWarmSection(regular),true);
 for(const variation of [{visible:false},{online:false},{saveData:true},{effectiveType:"2g"},{effectiveType:"slow-2g"},{organizationId:""}])
   assert.equal(shouldWarmSection({...regular,...variation}),false);
});

test("pré-carregamento atende somente seção autorizada e salva uma vez por empresa",async()=>{
 const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const calls=[];
 const invoke=async(name,payload)=>{calls.push({name,payload});return {data:{ok:true,organization_id:payload.organization_id,orders:[]}};};
 const common={queryClient,invoke,organizationId:"tenant-a",section:"finance",range:{start:"2026-11-01",end:"2026-11-12"}};
 assert.equal(await prefetchSectionData(common),true);
 assert.equal(await prefetchSectionData(common),true);
 assert.equal(calls.length,1,"não repete requisição já armazenada");
 assert.equal(calls[0].payload.organization_id,"tenant-a");
 assert.equal(await prefetchSectionData({...common,organizationId:"tenant-b"}),true);
 assert.equal(calls.length,2,"troca de empresa não reaproveita resposta de outro tenant");
 assert.equal(queryClient.getQueryData(sectionDataKey("tenant-b","finance",common.range)).organization_id,"tenant-b");
 queryClient.clear();
});

test("preload não dispara busca para PDV ou Nex ou celular em modo economia",async()=>{
 let requested=0;
 const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const invoke=async()=>{requested++;return {data:{ok:true}};};
 for(const section of ["pos","nex","integration","products","orders-board"]){
   assert.equal(await prefetchSectionData({queryClient,invoke,organizationId:"tenant-a",section}),false);
 }
 assert.equal(await prefetchSectionData({queryClient,invoke,organizationId:"tenant-a",section:"finance",saveData:true}),false);
 assert.equal(requested,0);
 queryClient.clear();
});

test("pré-carregamento falho não bloqueia abertura da página nem mantém dados inválidos",async()=>{
 const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const ok=await prefetchSectionData({queryClient,invoke:async()=>{throw new Error("temporário");},organizationId:"loja-a",section:"goals"});
 assert.equal(ok,false);
 assert.equal(queryClient.getQueryData(sectionDataKey("loja-a","goals")),undefined);
 queryClient.clear();
});

test("rotas, Nex, PDV e cardápio têm divisão de código e loading visível",()=>{
 const app=read("src/App.jsx");
 assert.match(app,/const StoreMenu = lazy\(\(\) => import\("@\/pages\/StoreMenu"\)\)/);
 assert.match(app,/const ProtectedApp = lazy\(\(\) => import\("@\/components\/delivery\/ProtectedApp"\)\)/);
 assert.match(app,/<Suspense fallback=/);
 const auth=read("src/components/delivery/ProtectedApp.jsx");
 assert.match(auth,/const Dashboard = lazy\(\(\) => import\("@\/pages\/Dashboard"\)\)/);
 assert.match(auth,/const Login = lazy\(\(\) => import\("@\/pages\/Login"\)\)/);
 assert.match(auth,/<AuthProvider>/);
 const dash=read("src/pages/Dashboard.jsx");
 for(const page of ["PosPanel","ProductsPanel","StorePanel","NexPanel","OrdersWorkspace"])
   assert.match(dash,new RegExp("const "+page+" = lazy\\("));
 assert.match(dash,/<Suspense fallback=\{<Loading \/>\}>/);
});

test("consulta histórica de pedidos só começa quando aba InstaDelivery é aberta",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 const workspace=read("src/components/delivery/OrdersWorkspace.jsx");
 assert.match(dash,/needsCoreData\(section, ordersLegacyVisible\)/);
 assert.match(workspace,/onExternalVisibleChange\?\.\(id==="external"\)/);
 assert.match(workspace,/externalLoading\?/);
 assert.match(workspace,/Painel de pedidos/);
});

test("consultas diretas de fallback continuam limitadas à empresa correta",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 for(const entity of ["InstaOrder","OrderPayment","OrderItem","Payable","WebhookEvent","IntegrationCredential"])
   assert.match(dash,new RegExp("base44\\.entities\\."+entity+"\\.filter\\(\\{ organization_id: selectedOrganization \\}"));
 assert.doesNotMatch(dash,/base44\.entities\.InstaOrder\.list\(/);
 assert.match(dash,/placeholderData:.*previousQuery\?\.queryKey\?\.\[1\] === selectedOrganization/);
});

test("nenhum novo dado financeiro é inventado quando a consulta devolve vazio",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 assert.match(dash,/const missingOrders = !Array\.isArray\(endpointData\.orders\);/);
 assert.match(dash,/const missingPayables = !Array\.isArray\(endpointData\.payables\);/);
 assert.match(dash,/const missingGoals = !Array\.isArray\(endpointData\.goals\);/);
 const fn=read("base44/functions/getDeliverySectionData/handler.ts");
 assert.match(fn,/const orders = await entities\.InstaOrder\.filter\(orderQuery, "-sold_at", 5000\);/);
 assert.doesNotMatch(fn,/InstaOrder\.filter\(orderQuery, "-sold_at", 5000\)\.catch\(\(\) => \[\]\)/);
});

test("relatório PDV só carrega biblioteca PDF ao exportar e não refaz download ao trocar período",()=>{
 const source=read("src/components/delivery/PosReportPanel.jsx");
 assert.doesNotMatch(source,/^import \{ jsPDF \} from "jspdf";/m);
 assert.match(source,/await import\("jspdf"\)/);
 assert.match(source,/queryKey: \["pos-sales-report", selectedOrganization\]/);
 assert.doesNotMatch(source,/queryKey: \["pos-sales-report", selectedOrganization, range/);
 assert.match(source,/event\.data\.organization_id !== selectedOrganization/);
 assert.match(source,/setExportingPDF\(true\)/);
 assert.match(source,/disabled=\{filteredSales\.length === 0 \|\| exportingPDF\}/);
});
test("sistemas de data/hora usam formatadores globais sem milhares de instâncias Intl por lista",()=>{
 const source=read("src/pages/Dashboard.jsx");
 assert.match(source,/const dateKeyFormatter = new Intl\.DateTimeFormat/);
 assert.match(source,/const hourKeyFormatter = new Intl\.DateTimeFormat/);
 assert.match(source,/dateKeyFormatter\.format\(new Date\(value\)\)/);
 assert.match(source,/hourKeyFormatter\.format\(new Date\(value\)\)/);
});
test("consulta backend sobrepõe busca de loja com pedidos sem remover validação do tenant",()=>{
 const source=read("base44/functions/getDeliverySectionData/handler.ts");
 assert.ok(source.indexOf("const storesPromise =") < source.indexOf("const orders = await entities.InstaOrder.filter"));
 assert.ok(source.indexOf("result.stores = await storesPromise") > source.indexOf('if (section === "goals")'));
 assert.match(source,/resolveOrganization\(base44/);
});
test("carregamento demorado informa o usuário e oferece recuperação sem recarregar sozinho",()=>{
 const loading=read("src/components/delivery/performance/LoadingState.jsx");
 const boundary=read("src/components/delivery/performance/AppLoadBoundary.jsx");
 const app=read("src/App.jsx");
 const dash=read("src/pages/Dashboard.jsx");
 assert.match(loading,/7000/);
 assert.match(loading,/O carregamento está demorando mais que o normal/);
 assert.match(loading,/Recarregar página/);
 assert.match(loading,/window\.location\.reload\(\)/);
 assert.match(loading,/clearTimeout\(timer\)/);
 assert.match(boundary,/getDerivedStateFromError/);
 assert.match(boundary,/componentDidCatch/);
 assert.match(boundary,/antes de repetir|Antes de repetir/);
 assert.match(app,/<AppLoadBoundary>/);
 assert.match(app,/<LoadingState label="Abrindo a página\.\.\." \/>/);
 assert.match(dash,/<AppLoadBoundary key=\{section\}>/);
 assert.match(dash,/<LoadingState label="Carregando dados do Next Delivery\.\.\." \/>/);
});
test("logout remove cache temporário de dados de clientes e empresa",()=>{
 const auth=read("src/lib/AuthContext.jsx");
 assert.match(auth,/const logout = \(shouldRedirect = true\) => \{[\s\S]*?queryClientInstance\.clear\(\)/);
 assert.match(auth,/checkUserAuth/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {QueryClient} from "@tanstack/react-query";
import {activeSubscriptions,getClientNetworkHints,needsCoreData,sectionDataKey,shouldWarmSection} from "../src/components/delivery/performance/sectionLoadModel.mjs";
import {prefetchSectionData} from "../src/components/delivery/performance/prefetchSectionData.mjs";
const read=p=>fs.readFileSync(p,"utf8");

test("telas operacionais independentes não carregam a base gerencial",()=>{
 for(const page of ["pos","pos_report","store","products","nex","kitchen","analytics","goals","integration","orders"])
   assert.equal(needsCoreData(page),false,page);
 for(const page of ["overview","finance"])assert.equal(needsCoreData(page),true,page);
});

test("somente entidades nativas relevantes recebem inscrições gerenciais",()=>{
 for(const page of ["pos","store","products","nex","kitchen","pos_report","orders","integration","analytics","goals"])
   assert.deepEqual(activeSubscriptions(page),[]);
 assert.deepEqual(activeSubscriptions("finance"),["NativeOrder","PosSale","Payable"]);
 assert.deepEqual(activeSubscriptions("overview"),["NativeOrder","PosSale"]);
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

test("pré-carregamento salva uma consulta própria por empresa, sem compartilhar cache",async()=>{
 const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const calls=[];
 const load=org=>async()=>{calls.push(org);return {organization_id:org,receipts:[],payables:[]};};
 const common={queryClient,load:load("tenant-a"),organizationId:"tenant-a",section:"finance",range:{start:"2026-11-01",end:"2026-11-12"}};
 assert.equal(await prefetchSectionData(common),true);
 assert.equal(await prefetchSectionData(common),true);
 assert.deepEqual(calls,["tenant-a"]);
 assert.equal(await prefetchSectionData({...common,load:load("tenant-b"),organizationId:"tenant-b"}),true);
 assert.deepEqual(calls,["tenant-a","tenant-b"]);
 assert.equal(queryClient.getQueryData(sectionDataKey("tenant-b","finance",common.range)).organization_id,"tenant-b");
 queryClient.clear();
});

test("preload não dispara busca para PDV, Nex, integração ou modo economia",async()=>{
 let requested=0;
 const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const load=async()=>{requested++;return {receipts:[],payables:[]};};
 for(const section of ["pos","nex","integration","products","orders","goals","analytics"])
   assert.equal(await prefetchSectionData({queryClient,load,organizationId:"tenant-a",section}),false);
 assert.equal(await prefetchSectionData({queryClient,load,organizationId:"tenant-a",section:"finance",saveData:true}),false);
 assert.equal(requested,0);
 queryClient.clear();
});

test("pré-carregamento falho não mantém dados inválidos",async()=>{
 const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const ok=await prefetchSectionData({queryClient,load:async()=>{throw new Error("temporário");},organizationId:"loja-a",section:"finance"});
 assert.equal(ok,false);
 assert.equal(queryClient.getQueryData(sectionDataKey("loja-a","finance")),undefined);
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

test("painel de pedidos não consulta integração externa nem monta histórico legado",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 const workspace=read("src/components/delivery/OrdersWorkspace.jsx");
 const board=read("src/components/delivery/orders/OrdersBoard.jsx");
 assert.match(workspace,/<OrdersBoard/);
 assert.doesNotMatch(workspace,/InstaDelivery|renderExternalOrders|onExternalVisibleChange/);
 assert.doesNotMatch(board,/InstaOrder|normalizeInsta/);
 assert.doesNotMatch(dash,/InstaOrder|getDeliverySectionData|getDeliveryAnalytics/);
});

test("consultas próprias continuam limitadas à empresa correta e cache independente",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 const model=read("src/components/delivery/finance/nativeFinanceModel.mjs");
 assert.match(dash,/sectionDataKey\(selectedOrganization,section\)/);
 assert.match(dash,/loadNativeData\(base44.entities,selectedOrganization,section==="finance"\)/);
 assert.match(model,/organization_id:organizationId/);
 assert.match(model,/row.organization_id!==organizationId/);
 assert.doesNotMatch(dash,/placeholderData:/);
});

test("falhas financeiras não são interpretadas como recebimento zero",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 const model=read("src/components/delivery/finance/nativeFinanceModel.mjs");
 assert.match(dash,/dataQuery.isError/);
 assert.match(dash,/Não foi possível confirmar os valores/);
 assert.match(model,/Resposta financeira inválida/);
 assert.match(model,/Paginação incompleta/);
 assert.match(model,/Limite financeiro atingido/);
 assert.doesNotMatch(model,/\.catch\(\(\)\s*=>\s*\[\]\)/);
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
test("datas e horas reutilizam formatadores globais",()=>{
 const source=read("src/pages/Dashboard.jsx");
 assert.match(source,/const dateKeyFormatter = new Intl\.DateTimeFormat/);
 assert.match(source,/const dateTimeFormatter = new Intl\.DateTimeFormat/);
 assert.match(source,/dateKeyFormatter\.format\(new Date\(value\)\)/);
 assert.match(source,/dateTimeFormatter\.format\(new Date\(value\)\)/);
});

test("endpoints descontinuados não consultam nem modificam dados",()=>{
 for(const name of ["instadeliveryWebhook","instadeliveryMcp","manageIntegrationCredential","getDeliverySectionData","getDeliveryAnalytics"]){
   const source=read("base44/functions/"+name+"/entry.ts");
   assert.match(source,/status:410/);
   assert.doesNotMatch(source,/createClientFromRequest|\.entities\.|handleRequest|\.handler/);
   assert.equal(fs.existsSync("base44/functions/"+name+"/handler.ts"),false);
 }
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
 assert.match(dash,/<LoadingState label="Carregando dados do Faturê\.\.\." \/>/);
});
test("logout remove cache temporário de dados de clientes e empresa",()=>{
 const auth=read("src/lib/AuthContext.jsx");
 assert.match(auth,/const logout = \(shouldRedirect = true\) => \{[\s\S]*?queryClientInstance\.clear\(\)/);
 assert.match(auth,/checkUserAuth/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=p=>fs.readFileSync(p,"utf8");

test("proprietários podem cadastrar catálogo via função segura por empresa",()=>{
 const handler=read("base44/functions/manageMerchantCatalog/entry.ts");
 const workspace=read("src/components/delivery/catalog/CatalogWorkspace.jsx");
 const items=read("src/components/delivery/catalog/CatalogItems.jsx");
 const categories=read("src/components/delivery/catalog/CatalogGroups.jsx");
 const groups=read("src/components/delivery/ComplementGroupsPanel.jsx");
 assert.match(handler,/TenantMembership\.filter/);
 assert.match(handler,/access_role:"owner",active:true/);
 assert.match(handler,/organization_id:org/);
 assert.match(handler,/current\.updated_date!==expected/);
 assert.match(handler,/entity\.updateMany\(\{id,organization_id:org,updated_date:expected\}/);
 assert.match(handler,/entity\.create\(\{\.\.\.patch,organization_id:org/);
 assert.match(handler,/item_kind:kindFromBusiness/);
 assert.match(handler,/svc\.Ingredient\.filter\(\{organization_id:org,id:\{\$in:ids\}\}/);
 assert.match(workspace,/useTenantPermissions\(org,currentUser\)/);
 assert.match(workspace,/permissions\.can_edit_store===true/);
 for(const source of [items,categories,groups])assert.match(source,/base44\.functions\.invoke\("manageMerchantCatalog"/);
 assert.doesNotMatch(items,/base44\.entities\.Product\.(create|update)\(/);
 assert.doesNotMatch(categories,/base44\.entities\.ProductCategory\.(create|update)\(/);
 assert.doesNotMatch(groups,/base44\.entities\.ComplementGroup\.(create|update)\(/);
});

test("funcionários sem permissão não podem editar categorias, produtos e complementos nem pausar",()=>{
 const handler=read("base44/functions/manageMerchantCatalog/entry.ts");
 const pause=read("base44/functions/manageCatalogPause/entry.ts");
 assert.match(handler,/if\(!\(await authorized\(b44,user,org\)\)\)return fail/);
 assert.match(pause,/access_role:"owner",active:true/);
 assert.match(pause,/members.length!==1/);
 assert.match(handler,/Registro não encontrado nesta empresa/);
});

test("preços/taxas e estoque só são alterados por fluxo autorizado",()=>{
 const code=read("base44/functions/manageMerchantCatalog/entry.ts");
 const checkout=read("base44/functions/createNativeOrder/entry.ts");
 const ui=read("src/components/delivery/CheckoutFlow.jsx");
 assert.match(code,/const price=bounded\(data\.price,0,1000000\)/);
 assert.match(code,/stock_quantity:0/);
 assert.doesNotMatch(code,/stock_quantity:bounded\(data.stock_quantity/);
 assert.match(checkout,/A taxa de entrega ainda não foi configurada/);
 assert.match(ui,/configuredPayments=store=>/);
 assert.match(ui,/!hasPayment\|\|grandTotal===null/);
 assert.match(ui,/A empresa ainda precisa cadastrar as formas de pagamento/);
});

test("menu principal adapta rótulos e não apresenta PDV para serviços",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 assert.match(dash,/vertical==="services"/);
 assert.match(dash,/\{id:"appointments",label:"Agendamentos"/);
 assert.match(dash,/\{id:"products",label:"Catálogo"/);
 assert.match(dash,/\{ id: "products", label: "Catálogo"/);
 assert.match(dash,/\{ id: "pos", label: "PDV"/);
 assert.match(dash,/\{ id: "stock", label: "Estoque"/);
 assert.match(dash,/sections = \{/);
 assert.match(dash,/appointments: \(\) => <ServiceRequestsPanel/);
 assert.match(dash,/navItems\.map/);
});

test("número WhatsApp exige ativação restrita, não é habilitado automaticamente pelo login",()=>{
 const manager=read("base44/functions/manageNexWhatsApp/entry.ts");
 const view=read("src/components/delivery/nex/WhatsAppAutomationPanel.jsx");
 const receiver=read("base44/functions/nexWhatsAppCommerce/entry.ts");
 assert.match(view,/Ativar teste no WhatsApp/);
 assert.match(view,/O sistema vai configurar o webhook desta empresa/);
 assert.match(manager,/automation_mode:"test",test_phone:testPhone/);
 assert.match(manager,/if\(op==="enable_live"\)/);
 assert.match(manager,/if\(b\.confirm_live!==true\)/);
 assert.match(receiver,/if\(conn\.automation_mode==="test"&&!matchesTestPhone/);
 assert.match(receiver,/products:items\(products\)\.filter\(item=>store.business_vertical==="services"/);
 assert.match(receiver,/Date\.now\(\)-lastActivity>2\*60\*60\*1000/);
 assert.doesNotMatch(manager,/\/globalwebhook/);
});

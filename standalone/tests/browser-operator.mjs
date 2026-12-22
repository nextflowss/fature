import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {createRequire} from "node:module";
const [tools,fixturePath]=process.argv.slice(2);
const fixture=JSON.parse(readFileSync(fixturePath,"utf8"));
const {chromium}=createRequire(resolve(tools,"package.json"))("playwright-core");
const executablePath=["/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/opt/google/chrome/chrome"].find(existsSync);
if(!executablePath)throw Error("Chromium unavailable");
const origin="http://127.0.0.1:17844",browser=await chromium.launch({headless:true,executablePath,args:["--disable-background-networking"]});
const external=[],errors=[];
async function recordAudio(context){
 await context.addInitScript(()=>{
  window.__fatureTones=[];
  const original=OscillatorNode.prototype.start;
  OscillatorNode.prototype.start=function(...args){window.__fatureTones.push(this.frequency.value);return original.apply(this,args);};
 });
}
async function audioLength(page){return page.evaluate(()=>window.__fatureTones.length);}
async function waitPattern(page,offset,pattern){
 await page.waitForFunction(({offset,pattern})=>JSON.stringify(window.__fatureTones.slice(offset,offset+pattern.length))===JSON.stringify(pattern),{offset,pattern},{timeout:15000});
}
async function alertsReady(page){
 await page.getByRole("button",{name:/Notificações/}).waitFor();
 await page.getByText("Sincronizando alertas…",{exact:true}).waitFor({state:"hidden"});
}

async function login(context,account){
 await context.route("**/*",route=>{if(!route.request().url().startsWith(origin+"/")){external.push("external");return route.abort();}return route.continue();});
 const page=await context.newPage();page.on("pageerror",error=>{
  // Only synthetic fixtures exist here. Remove credentials, addresses/tokens,
  // and retain the exception category plus sanitized code-site for diagnosis.
  const clean=value=>String(value??"").replaceAll(fixture.password,"[redacted]").replace(/[A-Za-z0-9_-]{32,}/g,"[redacted]").replace(/[^\s@]+@[^\s@]+/g,"[email]").replace(/https?:\/\/[^\s)]+/g,"[url]").slice(0,400);
  errors.push({name:clean(error.name),message:clean(error.message),stack:clean(String(error.stack??"").split("\n").slice(1,4).join(" "))});
 });
 await page.goto(origin+"/operacao");await page.getByLabel("E-mail",{exact:true}).fill(account.email);await page.getByLabel("Senha",{exact:true}).fill(fixture.password);
 const res=page.waitForResponse(r=>r.url()===origin+"/api/session/login");await page.getByRole("button",{name:"Entrar",exact:true}).click();assert.equal((await res).status(),200);
 await page.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Pedidos",exact:true}).waitFor();
 return page;
}
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:"block"});
 await recordAudio(context);
 const page=await login(context,fixture.owner);
 await page.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"PDV",exact:true}).click();
 await page.getByRole("button",{name:/Lanche Operador/}).click();
 // Products without mandatory complements are added directly by the original POS.
 const custom=page.getByRole("button",{name:/Adicionar ao pedido/});
 if(await custom.isVisible())await custom.click();
 await page.getByRole("button",{name:"PIX",exact:true}).click();
 await page.getByRole("checkbox",{name:/Confirmo que recebi/}).check();
 page.on("dialog",dialog=>dialog.accept());
 const payment=page.waitForResponse(r=>r.url()===origin+"/api/commerce/managePosSale"&&r.request().postDataJSON()?.action==="finalize");
 await page.getByRole("button",{name:"Finalizar venda",exact:true}).click();
 const result=await payment;assert.equal(result.status(),200);const data=await result.json();assert.equal(data.total,20);
 await page.getByText("Venda finalizada e pagamento registrado.").waitFor();
 await page.screenshot({path:"lab-evidence/pos-1440.png",fullPage:true});
 await page.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Recebimentos",exact:true}).click();await page.getByText(/Total: R\$\s*20,00/).waitFor();
 await page.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Pedidos",exact:true}).click();
 await page.screenshot({path:"lab-evidence/operacao-pedidos-1440.png",fullPage:true});
 const nav=page.getByRole("navigation",{name:"Operação"});
 await nav.getByRole("button",{name:"Catálogo",exact:true}).click();
 await page.getByRole("button",{name:"Novo grupo",exact:true}).click();
 let dlg=page.getByRole("dialog");
 await dlg.getByLabel(/Nome do grupo/).fill("Grupo Admin Lab");
 let saved=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageMerchantCatalog"&&r.request().postDataJSON()?.kind==="category");
 await dlg.getByRole("button",{name:"Salvar grupo"}).click();assert.equal((await saved).status(),200);
 await dlg.waitFor({state:"hidden"});await page.getByText("Grupo Admin Lab",{exact:true}).waitFor();
 await page.getByRole("navigation",{name:"Gerenciamento de produtos"}).getByRole("button",{name:"Itens",exact:true}).click();
 await page.getByRole("button",{name:"Novo item",exact:true}).click();dlg=page.getByRole("dialog");
 await dlg.getByLabel(/^Nome/).fill("Produto Admin Lab");
 await dlg.getByLabel(/Preço-base/).fill("15");
 await dlg.getByLabel(/Custo por/).fill("6");
 await dlg.getByLabel("Grupo",{exact:true}).selectOption({label:"Grupo Admin Lab"});
 assert.equal(await dlg.getByLabel(/Escolher imagem/).count(),0);
 saved=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageMerchantCatalog"&&r.request().postDataJSON()?.kind==="product");
 await dlg.getByRole("button",{name:"Salvar item"}).click();assert.equal((await saved).status(),200);
 await dlg.waitFor({state:"hidden"});
 const product=page.locator("article").filter({has:page.getByRole("heading",{name:"Produto Admin Lab",exact:true})});
 await product.waitFor();await product.getByRole("button",{name:"Editar",exact:true}).click();
 dlg=page.getByRole("dialog");assert.equal(await dlg.getByLabel(/Custo por/).inputValue(),"6");
 await dlg.getByLabel(/Preço-base/).fill("16");
 saved=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageMerchantCatalog"&&r.request().postDataJSON()?.kind==="product");
 await dlg.getByRole("button",{name:"Salvar item"}).click();assert.equal((await saved).status(),200);
 await dlg.waitFor({state:"hidden"});await product.getByText(/R\$\s*16,00/).waitFor();
 let paused=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageCatalogPause");
 await product.getByRole("button",{name:"Pausar",exact:true}).click();assert.equal((await paused).status(),200);
 await product.getByRole("button",{name:"Reativar",exact:true}).waitFor();
 paused=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageCatalogPause");
 await product.getByRole("button",{name:"Reativar",exact:true}).click();assert.equal((await paused).status(),200);
 await product.getByRole("button",{name:"Pausar",exact:true}).waitFor();
 await page.screenshot({path:"lab-evidence/catalogo-1440.png",fullPage:true});
 await nav.getByRole("button",{name:"Estoque",exact:true}).click();
 await page.getByRole("navigation",{name:"Gerenciamento de produtos"}).getByRole("button",{name:"Matéria-prima",exact:true}).click();
 await page.getByRole("button",{name:"Nova matéria-prima",exact:true}).click();
 dlg=page.getByRole("dialog",{name:"Cadastro de matéria-prima"});
 await dlg.getByPlaceholder("Ex.: Mussarela").fill("Farinha Browser Lab");
 await dlg.getByLabel("Unidade",{exact:true}).selectOption("kg");
 await dlg.getByLabel(/Custo por unidade/).fill("4");
 saved=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageIngredient");
 await dlg.getByRole("button",{name:"Salvar matéria-prima",exact:true}).click();assert.equal((await saved).status(),200);
 await dlg.waitFor({state:"hidden"});
 const flour=page.locator("article").filter({has:page.getByRole("heading",{name:"Farinha Browser Lab",exact:true})});
 await flour.getByRole("button",{name:"Entrada",exact:true}).click();
 dlg=page.getByRole("dialog",{name:"Movimentação de estoque"});
 await dlg.getByLabel(/^Quantidade/).fill("5");
 await dlg.getByLabel(/^Motivo/).fill("Compra Browser Lab");
 saved=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageCatalogStock");
 await dlg.getByRole("button",{name:"Confirmar movimentação",exact:true}).click();assert.equal((await saved).status(),200);
 await dlg.waitFor({state:"hidden"});
 await page.getByRole("button",{name:"Histórico de movimentos",exact:true}).click();
 await page.getByText("Compra Browser Lab",{exact:true}).waitFor();
 await page.screenshot({path:"lab-evidence/estoque-1440.png",fullPage:true});
 await nav.getByRole("button",{name:"Catálogo",exact:true}).click();
 await page.getByRole("navigation",{name:"Gerenciamento de produtos"}).getByRole("button",{name:"Itens",exact:true}).click();
 await product.getByRole("button",{name:"Editar",exact:true}).click();
 dlg=page.getByRole("dialog");
 await dlg.getByRole("checkbox",{name:"Controlar unidades prontas em estoque"}).check();
 await dlg.getByRole("button",{name:"+ Ingrediente",exact:true}).click();
 await dlg.getByLabel("Ingrediente",{exact:true}).selectOption({label:"Farinha Browser Lab (kg)"});
 await dlg.getByLabel("Quantidade",{exact:true}).fill("0.5");
 saved=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageMerchantCatalog"&&r.request().postDataJSON()?.kind==="product");
 await dlg.getByRole("button",{name:"Salvar item",exact:true}).click();assert.equal((await saved).status(),200);
 await dlg.waitFor({state:"hidden"});
 await product.getByRole("button",{name:"Editar",exact:true}).click();
 dlg=page.getByRole("dialog");assert.equal(await dlg.getByLabel("Quantidade",{exact:true}).inputValue(),"0.5");
 assert.equal(await dlg.getByRole("checkbox",{name:"Controlar unidades prontas em estoque"}).isChecked(),true);
 await dlg.getByRole("button",{name:"Cancelar",exact:true}).click();
 console.log("PASS owner stock movement, history and persisted recipe in original UI");
 await nav.getByRole("button",{name:"Loja",exact:true}).click();
 await page.getByLabel("Nome do estabelecimento",{exact:true}).fill("Loja Browser Atualizada");
 await page.getByLabel("Tempo de preparo (minutos)",{exact:true}).fill("1");
 await page.getByLabel("Link curto do cardápio",{exact:true}).fill("lab-browser-"+fixture.org.slice(0,8));
 const settingsSave=page.waitForResponse(r=>r.url()===origin+"/api/commerce/manageStoreDetails");
 await page.getByRole("button",{name:"Salvar configurações",exact:true}).click();
 assert.equal((await settingsSave).status(),200);
 await page.getByText("Configurações salvas.",{exact:true}).waitFor();
 await nav.getByRole("button",{name:"Pedidos",exact:true}).click();
 await nav.getByRole("button",{name:"Loja",exact:true}).click();
 assert.equal(await page.getByLabel("Nome do estabelecimento",{exact:true}).inputValue(),"Loja Browser Atualizada");
 assert.equal(await page.getByLabel("Tempo de preparo (minutos)",{exact:true}).inputValue(),"1");
 assert.equal(await page.getByLabel("Link curto do cardápio",{exact:true}).inputValue(),"lab-browser-"+fixture.org.slice(0,8));
 await page.screenshot({path:"lab-evidence/loja-1440.png",fullPage:true});
 console.log("PASS native owner store settings persisted in original operator");
 await nav.getByRole("button",{name:"Equipe",exact:true}).click();
 await page.getByText(fixture.staff.email,{exact:true}).waitFor();
 const changed=page.waitForResponse(r=>r.url().includes("/api/team/")&&r.request().method()==="POST");
 await page.getByRole("button",{name:"Desativar",exact:true}).click();assert.equal((await changed).status(),200);
 await page.getByRole("button",{name:"Reativar",exact:true}).waitFor();
 const reactivated=page.waitForResponse(r=>r.url().includes("/api/team/")&&r.request().method()==="POST");
 await page.getByRole("button",{name:"Reativar",exact:true}).click();assert.equal((await reactivated).status(),200);
 await page.getByRole("button",{name:"Desativar",exact:true}).waitFor();


 const staffContext=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block"});await recordAudio(staffContext);const employee=await login(staffContext,fixture.staff);
 assert.equal(await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Catálogo",exact:true}).count(),0);
 assert.equal(await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Estoque",exact:true}).count(),0);
 assert.equal(await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Loja",exact:true}).count(),0);
 assert.equal(await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Equipe",exact:true}).count(),0);
 await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"PDV",exact:true}).click();await employee.getByRole("button",{name:/Lanche Operador/}).waitFor();
 const auth=await fetch(origin+"/api/session/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:fixture.owner.email,password:fixture.password})});assert.equal(auth.status,200);const token=(await auth.json()).token;
 // Actual incoming checkout, global alert on both open operator views, and real
 // one-minute preparation timer; Web Audio oscillator calls (not a physical speaker).
 await alertsReady(page);await alertsReady(employee);
 for(const current of [page,employee]){
  await current.getByRole("button",{name:"Ativar som",exact:true}).click();
  await current.getByRole("button",{name:"Silenciar alertas",exact:true}).waitFor();
  await waitPattern(current,0,[660,880,1040,880]);
 }
 const beforeOwner=await audioLength(page),beforeStaff=await audioLength(employee);
 const newOrder=await fetch(origin+"/api/public/createNativeOrder",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({slug:"lab-browser-"+fixture.org.slice(0,8),customer_name:"Cliente Notificação Fictício",customer_phone:"98900000000",fulfillment_type:"pickup",payment_method:"PIX",client_request_id:crypto.randomUUID(),expected_total:20,items:[{product_id:fixture.product,quantity:1,selections:[]}]})});
 assert.equal(newOrder.status,200);const orderData=await newOrder.json();const ticket=orderData.ticket_number;
 for(const [current,offset] of [[page,beforeOwner],[employee,beforeStaff]]){
  await current.getByText("Novo pedido #"+ticket,{exact:true}).waitFor({timeout:15000});
  await waitPattern(current,offset,[660,880,1040,880]);
  await current.getByRole("button",{name:/Notificações/}).click();
  await current.locator("#order-notification-list").getByText("Pedido #"+ticket,{exact:true}).waitFor();
  await current.locator("#order-notification-list").getByText("Nova",{exact:true}).waitFor();
 }
 await page.getByRole("button",{name:"Marcar como lidas",exact:true}).click();
 assert.equal(await page.locator("#order-notification-list").getByText("Nova",{exact:true}).count(),0);
 assert.equal(await employee.locator("#order-notification-list").getByText("Nova",{exact:true}).count(),1);
 await page.screenshot({path:"lab-evidence/notificacoes-1440.png",fullPage:true});
 await employee.screenshot({path:"lab-evidence/notificacoes-390.png",fullPage:true});
 const advance=async expected_status=>fetch(origin+"/api/commerce/manageKitchen",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify({organization_id:fixture.org,action:"advance",source:"native",id:orderData.order_id,expected_status})});
 assert.equal((await advance("received")).status,200);
 await page.getByRole("button",{name:/Em preparo: 1/}).waitFor({timeout:15000});
 await page.getByRole("button",{name:/Em preparo: 1/}).click();
 await page.locator("#order-prep-list").getByText(/1 min restantes/).waitFor();
 // Await a genuine elapsed deadline, no mocked API or browser time.
 await page.getByText("Pedido #"+ticket+" atrasado",{exact:true}).waitFor({timeout:75000});
 await employee.getByText("Pedido #"+ticket+" atrasado",{exact:true}).waitFor({timeout:15000});
 await waitPattern(page,beforeOwner+4,[370,310]);await waitPattern(employee,beforeStaff+4,[370,310]);
 await page.locator("#order-prep-list").getByText(/min de atraso/).waitFor();
 assert.equal(await page.locator("#order-notification-list").getByText("Nova",{exact:true}).count(),0);
 // Polling cannot replay the same alert; completing preparation clears the timer.
 await page.waitForTimeout(5000);
 assert.equal(await audioLength(page),beforeOwner+6);assert.equal(await audioLength(employee),beforeStaff+6);
 await page.screenshot({path:"lab-evidence/preparo-atrasado-1440.png",fullPage:true});
 assert.equal((await advance("preparing")).status,200);
 await page.getByRole("button",{name:/Em preparo: 0/}).waitFor({timeout:15000});
 await page.close();
 const restored=await login(context,fixture.owner);await alertsReady(restored);
 await restored.getByRole("button",{name:/Liberar som|Silenciar alertas/}).waitFor();
 await restored.getByRole("button",{name:/Notificações/}).click();
 await restored.locator("#order-notification-list").getByText("Pedido #"+ticket,{exact:true}).waitFor();
 assert.equal(await restored.locator("#order-notification-list").getByText("Nova",{exact:true}).count(),0);
 assert.equal(await restored.getByText("Novo pedido #"+ticket,{exact:true}).count(),0);
 console.log("PASS global native alerts desktop/mobile-width, real preparation deadline, distinct Web Audio, read state and preference persisted");
 const revoke=await fetch(origin+"/api/team/"+fixture.staff.id+"/active",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify({active:false})});assert.equal(revoke.status,200);
 await employee.getByRole("heading",{name:"Faturê · Acesso ao laboratório"}).waitFor({timeout:15000});
 assert.equal(await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"PDV",exact:true}).count(),0);
 assert.equal(external.length,0);
 if(errors.length)console.error("FATURE_BROWSER_PAGE_ERRORS",JSON.stringify(errors));
 assert.equal(errors.length,0);
 console.log("PASS original operator PDV, persisted receipt, orders and browser session revocation; no external calls");
}finally{await browser.close();}


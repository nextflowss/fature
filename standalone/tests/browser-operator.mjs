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
async function login(context,account){
 await context.route("**/*",route=>{if(!route.request().url().startsWith(origin+"/")){external.push("external");return route.abort();}return route.continue();});
 const page=await context.newPage();page.on("pageerror",()=>errors.push("page error"));
 await page.goto(origin+"/operacao");await page.getByLabel("E-mail",{exact:true}).fill(account.email);await page.getByLabel("Senha",{exact:true}).fill(fixture.password);
 const res=page.waitForResponse(r=>r.url()===origin+"/api/session/login");await page.getByRole("button",{name:"Entrar",exact:true}).click();assert.equal((await res).status(),200);
 await page.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"Pedidos",exact:true}).waitFor();
 return page;
}
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:"block"});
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
 const staffContext=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block"});const employee=await login(staffContext,fixture.staff);
 await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"PDV",exact:true}).click();await employee.getByRole("button",{name:/Lanche Operador/}).waitFor();
 const auth=await fetch(origin+"/api/session/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:fixture.owner.email,password:fixture.password})});assert.equal(auth.status,200);const token=(await auth.json()).token;
 const revoke=await fetch(origin+"/api/team/"+fixture.staff.id+"/active",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify({active:false})});assert.equal(revoke.status,200);
 await employee.getByRole("heading",{name:"Faturê · Acesso ao laboratório"}).waitFor({timeout:15000});
 assert.equal(await employee.getByRole("navigation",{name:"Operação"}).getByRole("button",{name:"PDV",exact:true}).count(),0);
 assert.equal(external.length,0);assert.equal(errors.length,0);
 console.log("PASS original operator PDV, persisted receipt, orders and browser session revocation; no external calls");
}finally{await browser.close();}

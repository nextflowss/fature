import assert from "node:assert/strict";
import {existsSync,mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {createRequire} from "node:module";
const [tools,slug]=process.argv.slice(2);
assert.match(slug||"",/^lab-[a-f0-9]{8}$/);
const {chromium}=createRequire(resolve(tools,"package.json"))("playwright-core");
const executablePath=["/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/opt/google/chrome/chrome"].find(existsSync);
if(!executablePath)throw Error("Chromium unavailable");
const origin="http://127.0.0.1:17844";
const browser=await chromium.launch({headless:true,executablePath,args:["--disable-background-networking"]});
mkdirSync("lab-evidence",{recursive:true});
try{
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});
  const external=[],errors=[];
  await context.route("**/*",route=>{if(!route.request().url().startsWith(origin+"/")){external.push("external");return route.abort();}return route.continue();});
  const page=await context.newPage();
  page.on("pageerror",()=>errors.push("page error"));
  await page.goto(origin+"/"+slug);
  await page.getByRole("button",{name:/Pedir Lanche Fictício/}).first().click();
  await page.getByRole("button",{name:/Queijo Fictício/}).click();
  await page.getByRole("button",{name:"Próximo",exact:true}).click();
  await page.getByRole("button",{name:/Adicionar ao pedido/}).click();
  await page.getByRole("button",{name:"Finalizar pedido",exact:true}).click();
  await page.getByPlaceholder("Digite seu nome").fill("Cliente Fictício Browser");
  await page.getByPlaceholder("(98) 99999-9999").fill("98900000000");
  await page.getByRole("button",{name:"Retirada",exact:true}).click();
  await page.getByRole("button",{name:"Continuar",exact:true}).click();
  await page.getByRole("button",{name:"Revisar pedido",exact:true}).click();
  const response=page.waitForResponse(r=>r.url()===origin+"/api/public/createNativeOrder"&&r.request().method()==="POST");
  await page.getByRole("button",{name:/Confirmar pedido/}).click();
  const result=await response;assert.equal(result.status(),200);
  const body=await result.json();assert.equal(body.ok,true);assert.equal(body.total,23);
  await page.getByText("Pedido recebido!",{exact:true}).waitFor();
  assert.equal(external.length,0);assert.equal(errors.length,0);
  await page.screenshot({path:"lab-evidence/checkout-"+width+".png",fullPage:true});
  console.log("PASS real storefront checkout "+width+"px; Node/PostgreSQL; no external calls");
  await context.close();
 }
}finally{await browser.close();}

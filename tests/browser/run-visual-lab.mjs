import assert from "node:assert/strict";
import {existsSync,mkdtempSync,readFileSync,statSync,rmSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {resolve,join,extname,sep} from "node:path";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {build} from "vite";
import react from "@vitejs/plugin-react";

const toolsDir=process.argv[2];
if(!toolsDir)throw Error("Browser tools directory required");
const {chromium}=createRequire(resolve(toolsDir,"package.json"))("playwright-core");
const executablePath=["/usr/bin/google-chrome","/usr/bin/google-chrome-stable","/usr/bin/chromium","/opt/google/chrome/chrome"].find(existsSync);
if(!executablePath)throw Error("Installed Chromium/Chrome required");
const out=mkdtempSync(join(tmpdir(),"fature-visual-"));
const evidence=resolve("visual-lab-evidence");
mkdirSync(evidence,{recursive:true});
let server,browser;
try{
 await build({configFile:false,root:process.cwd(),plugins:[react()],resolve:{alias:[
  {find:/^@\/api\/base44Client(?:\.js)?$/,replacement:resolve("tests/browser/base44-fixture.mjs")},
  {find:/^\.\/nex\/Nex(?:WhatsAppPanel|OpenAIStatus)(?:\.jsx)?$/,replacement:resolve("tests/browser/integration-fixture.jsx")},
  {find:"@",replacement:resolve("src")}
 ]},build:{outDir:out,emptyOutDir:true,rollupOptions:{input:resolve("tests/browser/visual-lab.html")}}});
 const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8"};
 server=createServer((req,res)=>{
  const file=resolve(out,"."+new URL(req.url,"http://127.0.0.1").pathname);
  if(!file.startsWith(out+sep)||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"});
  res.end(readFileSync(file));
 });
 await new Promise((ok,fail)=>{server.once("error",fail);server.listen(0,"127.0.0.1",ok);});
 const origin="http://127.0.0.1:"+server.address().port;
 const url=origin+"/tests/browser/visual-lab.html";
 browser=await chromium.launch({headless:true,executablePath,args:["--disable-background-networking"]});
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block"});
  const external=[],errors=[];
  await context.route("**/*",route=>{if(!route.request().url().startsWith(origin+"/")){external.push("external request");return route.abort();}return route.continue();});
  const page=await context.newPage();
  page.on("pageerror",()=>errors.push("page error"));
  await page.goto(url);
  const wa=page.getByRole("tab",{name:"WhatsApp"}),ai=page.getByRole("tab",{name:"OpenAI"});
  await wa.waitFor({state:"visible"});
  assert.equal(await wa.getAttribute("tabindex"),"0");
  assert.equal(await ai.getAttribute("tabindex"),"-1");
  await wa.focus();await page.keyboard.press("ArrowRight");
  assert.equal(await ai.getAttribute("aria-selected"),"true");
  assert.equal(await ai.evaluate(el=>document.activeElement===el),true);
  assert.equal(await ai.evaluate(el=>getComputedStyle(el).outlineStyle),"solid");
  await page.keyboard.press("Home");
  assert.equal(await wa.getAttribute("aria-selected"),"true");
  await page.keyboard.press("End");
  assert.equal(await ai.getAttribute("aria-selected"),"true");
  await page.keyboard.press("ArrowRight");
  assert.equal(await wa.getAttribute("aria-selected"),"true");
  const row=page.locator('[data-order-key="native:lab-order"]');
  await row.waitFor({state:"visible"});
  assert.ok((await row.innerText()).includes("Status: Recebido"));
  assert.ok((await row.innerText()).includes("Pagamento pendente"));
  const pay=row.getByRole("button",{name:"Registrar pagamento"});
  assert.ok((await pay.boundingBox()).height>=44);
  const details=row.getByRole("button",{name:"Exibir detalhes"});
  await details.focus();await page.keyboard.press("Enter");
  assert.equal(await row.getByRole("button",{name:"Ocultar detalhes"}).getAttribute("aria-expanded"),"true");
  await page.keyboard.press("Enter");
  assert.equal(await row.getByRole("button",{name:"Exibir detalhes"}).getAttribute("aria-expanded"),"false");
  const search=page.getByRole("textbox",{name:"Filtrar por ID ou nome"});
  assert.ok(await search.isVisible());
  if(width<768)assert.ok(parseFloat(await search.evaluate(el=>getComputedStyle(el).fontSize))>=16);
  const outside=await page.locator('[data-testid="board"] button:visible, [data-testid="board"] input:visible, [data-testid="integrations"] button:visible').evaluateAll(els=>els.filter(el=>{const r=el.getBoundingClientRect();return r.left<-1||r.right>innerWidth+1;}).length);
  assert.equal(outside,0,"visible controls must fit viewport "+width);
  const colors=await page.locator('[data-testid="storefront"] strong').evaluate(el=>({fg:getComputedStyle(el).color,bg:getComputedStyle(el.closest("button")).backgroundColor}));
  const lum=rgb=>{const c=rgb.match(/\d+(?:\.\d+)?/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
  const fg=lum(colors.fg),bg=lum(colors.bg);assert.ok((Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)>=4.5);
  await page.screenshot({path:join(evidence,"visual-"+width+".png"),fullPage:true});
  await page.goto(url+"?case=disabled");
  await page.getByRole("tab",{name:"WhatsApp"}).waitFor();
  assert.equal(await page.getByRole("tab",{name:"OpenAI"}).count(),0);
  await page.goto(url+"?case=denied");
  await page.getByText("Somente o proprietário da empresa ou administrador pode conectar", {exact:false}).waitFor();
  assert.equal(await page.getByTestId("fixture-integration-panel").count(),0);
  await page.getByRole("tab",{name:"OpenAI"}).click();
  await page.getByText("Somente o responsável da empresa pode configurar o Nex IA.",{exact:true}).waitFor();
  assert.equal(await page.getByTestId("fixture-integration-panel").count(),0);
  assert.equal(external.length,0);assert.equal(errors.length,0);
  console.log("PASS visual browser "+width+"px: keyboard, focus, state, controls, contrast, role/plan UI (mocked data)");
  await context.close();
 }
 console.log("Visual lab passed 4 viewports; no backend or external integration verified.");
}finally{await browser?.close();if(server)await new Promise(ok=>server.close(ok));rmSync(out,{recursive:true,force:true});}

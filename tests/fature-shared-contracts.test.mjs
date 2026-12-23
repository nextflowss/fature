import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {inspectContracts,validateManifest,syncContracts} from "../scripts/shared-contracts.mjs";

const manifest=JSON.parse(fs.readFileSync("scripts/shared-contracts.json","utf8"));
test("registered shared contracts and schema aliases are identical; new duplicate groups are visible",t=>{
 const result=syncContracts(process.cwd(),manifest);
 assert.deepEqual(result.drift,[]);
 assert.deepEqual(result.unregistered,[]);
 assert.equal(result.groups,manifest.groups.length);
 assert.equal(result.copies,manifest.groups.reduce((n,g)=>n+g.copies.length,0));
 t.diagnostic(result.groups+" canonical sources; "+result.copies+" synchronized copies");
});

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"fature-contracts-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source="base44/functions/one/rule.mjs",copy="base44/functions/two/rule.mjs";
 const write=(relative,content)=>{const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);};
 const read=relative=>fs.readFileSync(path.join(root,relative),"utf8");
 write(source,"export const value = 1;\n");write(copy,"export const value = 2;\n");
 return {root,source,copy,write,read,config:{version:1,groups:[{id:"test-rule",kind:"shared-rule",source,copies:[copy]}]}};
}
test("check detects drift without changing files; explicit sync is idempotent",t=>{
 const f=fixture(t);
 assert.equal(syncContracts(f.root,f.config).drift.length,1);
 assert.equal(f.read(f.copy),"export const value = 2;\n");
 const result=syncContracts(f.root,f.config,{write:true});
 assert.deepEqual(result.changed,[f.copy]);
 assert.deepEqual(result.drift,[]);
 assert.equal(f.read(f.copy),f.read(f.source));
 assert.deepEqual(syncContracts(f.root,f.config,{write:true}).changed,[]);
});
test("a missing target prevents synchronization before any file is changed",t=>{
 const f=fixture(t);
 f.config.groups[0].copies.push("base44/functions/missing/rule.mjs");
 assert.throws(()=>syncContracts(f.root,f.config,{write:true}));
 assert.equal(f.read(f.copy),"export const value = 2;\n");
});
test("manifest rejects overlapping ownership, path traversal and unsupported files",t=>{
 const f=fixture(t);
 for(const bad of ["../outside.mjs","base44/functions/../outside.mjs","docs/secret.json","base44\\functions\\file.mjs","base44/functions/folder/.env"]){
  assert.throws(()=>validateManifest({version:1,groups:[{id:"x",kind:"shared-rule",source:f.source,copies:[bad]}]}));
 }
 assert.throws(()=>validateManifest({version:1,groups:[{id:"x",kind:"shared-rule",source:f.source,copies:[f.source]}]}));
 assert.throws(()=>validateManifest({version:1,groups:[...f.config.groups,{id:"y",kind:"shared-rule",source:f.copy,copies:["src/new.mjs"]}]}));
});
test("new identical unregistered files are reported without automatically changing them",t=>{
 const f=fixture(t);
 syncContracts(f.root,f.config,{write:true});
 f.write("src/new.mjs",f.read(f.source));
 const result=syncContracts(f.root,f.config);
 assert.equal(result.unregistered.length,1);
 assert.ok(result.unregistered[0].includes("src/new.mjs"));
 assert.equal(f.read("src/new.mjs"),f.read(f.source));
});
test("dashboard uses one dynamic loader per module for both lazy rendering and hover warmup",()=>{
 const source=fs.readFileSync("src/pages/Dashboard.jsx","utf8");
 const targets=["FinancePanel","OrdersWorkspace","PosPanel","PosReportPanel","ProductsPanel","StorePanel","nex/NexPanel","store/ServiceRequestsPanel"];
 for(const name of targets){
  const needle='import("@/components/delivery/'+name+'")';
  assert.equal(source.split(needle).length-1,1,name);
 }
 for(const [component,key] of [["FinancePanel","finance"],["OrdersWorkspace","orders"],["PosPanel","pos"],["PosReportPanel","pos_report"],["ProductsPanel","products"],["StorePanel","store"],["NexPanel","nex"],["ServiceRequestsPanel","appointments"]])
  assert.ok(source.includes("const "+component+" = lazy(sectionModules."+key+");"),component);
 assert.match(source,/products:loadProductsPanel,\s*stock:loadProductsPanel/);
 assert.match(source,/sectionModules\[id\]\?\.\(\)/);
 assert.doesNotMatch(source,/prefetchSectionData/);
});

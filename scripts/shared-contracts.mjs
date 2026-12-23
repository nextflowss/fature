import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";

const ROOT=fileURLToPath(new URL("../",import.meta.url));
const MANIFEST=fileURLToPath(new URL("./shared-contracts.json",import.meta.url));
const ROOTS=["base44/entities","base44/functions","src"];
const EXT=/\.(?:mjs|js|jsx|ts|tsx|jsonc)$/;
const KINDS=new Set(["shared-rule","schema-alias","retired-endpoint"]);
const allowedPath=p=>typeof p==="string"&&p.split("/").every(x=>x&&x!=="."&&x!=="..")&&
 !p.includes("\\")&&!p.includes("\0")&&ROOTS.some(r=>p.startsWith(r+"/"))&&EXT.test(p);
const hash=b=>createHash("sha256").update(b).digest("hex");

export function validateManifest(manifest){
 if(manifest?.version!==1||!Array.isArray(manifest.groups)||!manifest.groups.length)
  throw Error("Invalid shared contract manifest");
 const owners=new Map(),ids=new Set();
 for(const group of manifest.groups){
  if(!group||typeof group.id!=="string"||!group.id||ids.has(group.id)||!KINDS.has(group.kind)||
    !Array.isArray(group.copies)||!group.copies.length)
   throw Error("Invalid or duplicate shared contract group");
  ids.add(group.id);
  for(const p of [group.source,...group.copies]){
   if(!allowedPath(p)||owners.has(p))throw Error("Invalid or duplicate shared contract path: "+String(p));
   owners.set(p,group.id);
  }
 }
 return owners;
}

function checkedFile(root,relative){
 const file=path.resolve(root,relative);
 const realRoot=fs.realpathSync(root);
 const real=fs.realpathSync(file);
 const back=path.relative(realRoot,real);
 if(!back||back===".."||back.startsWith(".."+path.sep)||path.isAbsolute(back)||!fs.lstatSync(file).isFile())
  throw Error("Not a regular repository file: "+relative);
 return file;
}

export function inspectContracts(root,manifest){
 const owners=validateManifest(manifest);
 const drift=[],copies=[];
 // Read every registered file before writing anything. A missing file is a hard error.
 for(const group of manifest.groups){
  const content=fs.readFileSync(checkedFile(root,group.source));
  for(const target of group.copies){
   const file=checkedFile(root,target);
   copies.push(target);
   if(!content.equals(fs.readFileSync(file)))
    drift.push({group:group.id,source:group.source,target,file,content});
  }
 }
 return {owners,drift,groups:manifest.groups.length,copies:copies.length};
}

export function discoverUnregisteredDuplicates(root,owners){
 const byHash=new Map();
 function visit(folder){
  for(const entry of fs.readdirSync(path.join(root,folder),{withFileTypes:true})){
   const relative=folder+"/"+entry.name;
   if(entry.isDirectory())visit(relative);
   else if(entry.isFile()&&EXT.test(relative)){
    const digest=hash(fs.readFileSync(checkedFile(root,relative)));
    const paths=byHash.get(digest)||[];
    paths.push(relative);byHash.set(digest,paths);
   }
  }
 }
 for(const dir of ROOTS)if(fs.existsSync(path.join(root,dir)))visit(dir);
 return [...byHash.values()].filter(paths=>paths.length>1&&
  (paths.some(p=>!owners.has(p))||new Set(paths.map(p=>owners.get(p))).size!==1));
}

export function syncContracts(root,manifest,{write=false}={}){
 const before=inspectContracts(root,manifest);
 if(write){
  // Explicit opt-in only. Never create/delete files or edit a canonical source.
  for(const diff of before.drift)fs.writeFileSync(diff.file,diff.content);
 }
 const after=write?inspectContracts(root,manifest):before;
 return {
  groups:after.groups,copies:after.copies,
  changed:write?before.drift.map(({target})=>target):[],
  drift:after.drift.map(({group,source,target})=>({group,source,target})),
  unregistered:discoverUnregisteredDuplicates(root,after.owners),
 };
}

function main(){
 const args=process.argv.slice(2);
 if(args.length>1||args.some(a=>!["--check","--write"].includes(a)))throw Error("Usage: node scripts/shared-contracts.mjs [--check|--write]");
 const manifest=JSON.parse(fs.readFileSync(MANIFEST,"utf8"));
 const result=syncContracts(ROOT,manifest,{write:args[0]==="--write"});
 for(const d of result.drift)console.error("Drift: "+d.group+" | "+d.target+" != "+d.source);
 for(const group of result.unregistered)console.error("Unregistered duplicate group: "+group.join(", "));
 for(const file of result.changed)console.log("Synced: "+file);
 console.log("Shared contracts: "+result.groups+" sources, "+result.copies+" copies, "+result.drift.length+" drift, "+result.unregistered.length+" unregistered groups");
 if(result.drift.length||result.unregistered.length)process.exitCode=1;
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{main();}catch(error){console.error("Shared contracts check failed: "+error.message);process.exitCode=1;}
}

// Verification only. Native JavaScript source is versioned under standalone/ported.
import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("../ported/",import.meta.url));
const modules=["getPublicMenu","createNativeOrder","manageKitchen","manageBoardOrder","managePosSale","getMyDeliveryPermissions","manageMerchantCatalog","manageCatalogPause","manageStoreAvailability","manageStoreSchedule","manageDeliveryZones","manageStoreBranding","manageStoreDetails","manageGeneralSettings","createServiceRequest","manageServiceRequests"];
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):e.isFile()?[join(dir,e.name)]:[]);}
for(const path of walk(root)){
 if(!path.endsWith(".mjs"))throw Error("Unexpected native handler source");
 const source=readFileSync(path,"utf8");
 if(/(?:from\s*|import\s*\()\s*['"](?:npm:|https?:|@base44\/)/.test(source)||/\bDeno\./.test(source))throw Error("Unreviewed legacy/runtime dependency: "+path);
}
for(const name of modules){const loaded=await import(new URL("../ported/"+name+"/entry.mjs",import.meta.url));assert.equal(typeof loaded.default,"function");}
await import("../ported/stockRules.mjs");
await import("../ported/nativeFinanceModel.mjs");
console.log("Native runtime verification complete: "+modules.length+" handlers, no SDK/Deno import.");

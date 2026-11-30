import {readFileSync,writeFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
for(const name of ["getPublicMenu","createNativeOrder","manageKitchen","manageBoardOrder","managePosSale","getMyDeliveryPermissions","manageMerchantCatalog","manageCatalogPause","manageStoreAvailability","manageStoreSchedule","manageDeliveryZones","manageStoreBranding","manageStoreDetails","manageGeneralSettings","createServiceRequest","manageServiceRequests"]){
 const source=readFileSync(new URL("../ported/"+name+"/entry.ts",import.meta.url),"utf8");
 const re=/import\s*\{\s*createClientFromRequest\s*\}\s*from\s*['"]npm:@base44\/sdk@[0-9.]+['"];?/g;
 if([...source.matchAll(re)].length!==1)throw Error("Unreviewed SDK import: "+name);
 const next=source.replace(re,'import {createClientFromRequest} from "../../src/provider.mjs";');
 if(/(?:from\s*|import\s*\()\s*['"](?:npm:|https?:)/.test(next)||/\bDeno\./.test(next))throw Error("Unreviewed dependency: "+name);
 writeFileSync(new URL("../ported/"+name+"/entry.mjs",import.meta.url),stripTypeScriptTypes(next));
}

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const source=fs.readFileSync("src/components/delivery/PosReportPanel.jsx","utf8");
test("PDV report uses bounded full history and blocks partial/error exports",()=>{
 assert.match(source,/readOwnRows\(base44\.entities\.PosSale,selectedOrganization,\{status:"completed"\},\{pageSize:500\}\)/);
 assert.match(source,/if \(salesQuery\.isError \|\| !salesQuery\.data\) return \[\]/);
 assert.match(source,/if \(exportingPDF \|\| salesQuery\.isError \|\| !filteredSales\.length\) return/);
 assert.match(source,/Não foi possível confirmar o histórico de vendas/);
 assert.match(source,/Tentar novamente/);
 assert.match(source,/sortedSales\.slice\(0, 50\)/);
 assert.match(source,/PDF completo/);
 assert.doesNotMatch(source,/limit: 1000/);
});
test("CI uses Node24-runtime actions and keeps the app Node22 baseline",()=>{
 const workflow=fs.readFileSync(".github/workflows/next-delivery-quality.yml","utf8");
 assert.match(workflow,/actions\/checkout@v5/);
 assert.match(workflow,/actions\/setup-node@v5/);
 assert.match(workflow,/persist-credentials: false/);
 assert.match(workflow,/node-version: "22"/);
});

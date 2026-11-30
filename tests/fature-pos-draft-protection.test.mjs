import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createDraft, hasUnsavedPosDraft, draftForNewTable } from "../src/components/delivery/pos/posModel.mjs";

const savedDraft = () => ({...createDraft(1),mode:"table",savedTable:{id:"table-1",payment_method:"Dinheiro"},customer:{...createDraft(1).customer,table_label:"Mesa 01",name:"Cliente fictício"},items:[{product_id:"p1",quantity:2}],saleRequestId:"old-request",tableDirty:false});
test("PDV: empty tabs and clean saved tables do not need a discard warning",()=>{
  assert.equal(hasUnsavedPosDraft(createDraft(1)),false);
  assert.equal(hasUnsavedPosDraft(savedDraft()),false);
});
test("PDV: unsaved items, customer data, table edits and payment drafts trigger protection",()=>{
  const d=createDraft(1);
  assert.equal(hasUnsavedPosDraft({...d,items:[{product_id:"p1"}]}),true);
  assert.equal(hasUnsavedPosDraft({...d,payment_method:"PIX"}),true);
  assert.equal(hasUnsavedPosDraft({...d,customer:{...d.customer,name:"Cliente fictício"}}),true);
  assert.equal(hasUnsavedPosDraft({...savedDraft(),tableDirty:true}),true);
  assert.equal(hasUnsavedPosDraft({...savedDraft(),payment_parts:[{method:"PIX",amount:5}]}),true);
  assert.equal(hasUnsavedPosDraft({...savedDraft(),payment_method:"PIX"}),true);
  assert.equal(hasUnsavedPosDraft({...savedDraft(),cash_received:"20"}),true);
});
test("PDV: opening a new table cannot copy a saved table's items, customer or request ID",()=>{
  const old=savedDraft();
  const next=draftForNewTable(old,"Mesa 02");
  assert.equal(next.id,old.id);
  assert.equal(next.customer.table_label,"Mesa 02");
  assert.equal(next.customer.name,"");
  assert.deepEqual(next.items,[]);
  assert.equal(next.saleRequestId,null);
  assert.equal(next.savedTable,null);
  assert.equal(old.items.length,1);
});
test("PDV: converting an unsaved counter cart to a table preserves the cart",()=>{
  const old={...createDraft(2),items:[{product_id:"p2",quantity:1}]};
  const next=draftForNewTable(old,"Mesa 03");
  assert.deepEqual(next.items,old.items);
  assert.equal(next.customer.table_label,"Mesa 03");
  assert.equal(next.mode,"table");
});
test("PDV: source wiring protects table changes, navigation and browser reload",()=>{
  const pos=readFileSync(new URL("../src/components/delivery/PosPanel.jsx",import.meta.url),"utf8");
  const dashboard=readFileSync(new URL("../src/pages/Dashboard.jsx",import.meta.url),"utf8");
  assert.match(pos,/hasUnsavedPosDraft\(draft\).*window\.confirm/);
  assert.match(pos,/draftForNewTable\(d,label\)/);
  assert.match(pos,/window\.addEventListener\("beforeunload",beforeUnload\)/);
  assert.match(dashboard,/exitGuardRef=\{posExitGuardRef\}/);
  assert.match(dashboard,/if \(id !== section && !canLeavePos\(\)\) return/);
});

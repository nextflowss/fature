import test from "node:test";
import assert from "node:assert/strict";
import { buildNativeReceipts, summarizeReceipts, readOwnRows, loadNativeData } from "../src/components/delivery/finance/nativeFinanceModel.mjs";
const paid={id:"same",organization_id:"A",payment_status:"paid",status:"completed",paid_at:"2026-11-29T12:00:00Z",total:35,payment_method:"PIX"};
test("only confirmed native receipts and closed PDV tables are counted once",()=>{
 const receipts=buildNativeReceipts([paid,{...paid,id:"pending",payment_status:"pending"},{...paid,id:"cancelled",payment_status:"pending",status:"cancelled"}],[{...paid,total:50,sale_type:"table",table_status:"closed",payment_parts:[{method:"PIX",amount:20},{method:"Dinheiro",amount:30}]}],"A");
 assert.equal(receipts.length,3);
 assert.deepEqual(summarizeReceipts(receipts),{total:85,count:2,average:42.5});
 assert.deepEqual(receipts.map(r=>r.method),["17","17","01"]);
});
test("financial tenant isolation and inconsistent paid state fail closed",()=>{
 assert.throws(()=>buildNativeReceipts([{...paid,organization_id:"B"}],[],"A"),/fora da empresa/);
 assert.throws(()=>buildNativeReceipts([],[{...paid,status:"open",sale_type:"table",table_status:"open"}],"A"),/conflitante/);
 assert.throws(()=>buildNativeReceipts([{...paid,status:"cancelled"}],[],"A"),/conflitante/);
 assert.throws(()=>buildNativeReceipts([paid,paid],[],"A"),/repetido/);
 assert.throws(()=>buildNativeReceipts([{...paid,paid_at:""}],[],"A"),/data/);
 assert.throws(()=>buildNativeReceipts([],[{...paid,payment_parts:[{method:"PIX",amount:10}]}],"A"),/parcelas/);
});
test("pagination reads all pages and never accepts duplicate or other-company rows",async()=>{
 const data=Array.from({length:201},(_,i)=>({id:String(i),organization_id:"A"}));
 const calls=[];
 const rows=await readOwnRows({filter:async(q,s,l,skip)=>{calls.push(skip);assert.equal(q.organization_id,"A");return data.slice(skip,skip+l);}},"A");
 assert.equal(rows.length,201);assert.deepEqual(calls,[0,200]);
 await assert.rejects(readOwnRows({filter:async()=>data.slice(0,200)},"A"),/inconsistente/);
 await assert.rejects(readOwnRows({filter:async()=>[{id:"x",organization_id:"B"}]},"A"),/inconsistente/);
 await assert.rejects(readOwnRows({filter:async()=>({error:"timeout"})},"A"),/inválida/);
});
test("native loader preserves expenses, refuses incomplete reads and skips expenses on overview",async()=>{
 const called=[];
 const entity=(name,rows)=>({filter:async(query)=>{called.push(name);assert.equal(query.organization_id,"A");return rows;}});
 const payable={id:"p",organization_id:"A",status:"paid",amount:12.50,paid_at:paid.paid_at};
 const entities={NativeOrder:entity("native",[paid]),PosSale:entity("pos",[]),Payable:entity("payable",[payable])};
 const overview=await loadNativeData(entities,"A",false);
 assert.deepEqual(called.sort(),["native","pos"]);assert.deepEqual(overview.payables,[]);
 const finance=await loadNativeData(entities,"A",true);
 assert.deepEqual(finance.payables,[payable]);assert.equal(summarizeReceipts(finance.receipts).total,35);
 await assert.rejects(loadNativeData({...entities,PosSale:{filter:async()=>{throw Error("offline");}}},"A",true),/offline/);
 await assert.rejects(loadNativeData({...entities,Payable:entity("payable",[{...payable,paid_at:null}])},"A",true),/data/);
});

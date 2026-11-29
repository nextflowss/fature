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


test("larger finance pages preserve complete totals with fewer requests",async t=>{
 const rows=Array.from({length:2001},(_,i)=>({...paid,id:"p"+i,total:10}));
 const calls=[];
 const entity={filter:async(q,sort,limit,skip,fields)=>{
   assert.equal(q.organization_id,"A");calls.push({limit,skip,fields});
   const page=rows.slice(skip,skip+limit);
   return fields?page.map(row=>Object.fromEntries(fields.filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]]))):page;
 }};
 const old=await readOwnRows(entity,"A",{payment_status:"paid"});
 const before=calls.length;calls.length=0;
 const result=await loadNativeData({NativeOrder:entity,PosSale:{filter:async()=>[]}},"A",false);
 assert.equal(before,11);assert.equal(calls.length,5);
 assert.equal(summarizeReceipts(result.receipts).total,20010);
 assert.equal(summarizeReceipts(buildNativeReceipts(old,[],"A")).total,20010);
 assert.ok(calls.every(c=>!c.fields.includes("items")&&!c.fields.includes("customer_name")&&c.fields.includes("paid_at")));
 t.diagnostic("2001 paid rows: 11 -> 5 requests, same total; projected overview data");
});

test("overview field projection preserves split payment totals and finance keeps details",async()=>{
 const sale={...paid,id:"pos1",sale_type:"table",table_status:"closed",total:50,payment_parts:[{method:"PIX",amount:20},{method:"Dinheiro",amount:30}],items:[{name:"Fictício",quantity:1}],customer_name:"Cliente teste"};
 const entity=data=>({filter:async(q,sort,limit,skip,fields)=>fields?data.map(row=>Object.fromEntries(fields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))):data});
 const entities={NativeOrder:entity([]),PosSale:entity([sale]),Payable:entity([])};
 const overview=await loadNativeData(entities,"A");
 const finance=await loadNativeData(entities,"A",true);
 assert.deepEqual(summarizeReceipts(overview.receipts),summarizeReceipts(finance.receipts));
 assert.deepEqual(overview.receipts.map(r=>r.cents),[2000,3000]);
 assert.deepEqual(overview.receipts[0].order.items,[]);
 assert.equal(finance.receipts[0].order.items.length,1);
 assert.equal(finance.receipts[0].order.customer,"Cliente teste");
});

test("report pagination covers more than the former 1000-row limit and fails closed",async()=>{
 const rows=Array.from({length:1251},(_,i)=>({...paid,id:"p"+i}));
 const pages=[];
 const result=await readOwnRows({filter:async(q,s,l,skip)=>{assert.equal(q.status,"completed");pages.push(skip);return rows.slice(skip,skip+l);}},"A",{status:"completed"},{pageSize:500});
 assert.equal(result.length,1251);assert.deepEqual(pages,[0,500,1000]);
 await assert.rejects(readOwnRows({filter:async(q,s,l,skip)=>{if(skip)throw Error("offline");return rows.slice(0,500);}},"A",{status:"completed"},{pageSize:500}),/offline/);
 await assert.rejects(readOwnRows({filter:async()=>rows},"A",{},{pageSize:500}),/inválida/);
 await assert.rejects(readOwnRows({filter:async()=>({items:[],has_more:true})},"A",{},{pageSize:500}),/incompleta/);
});

test("explicit final page and scope are honored without a redundant request",async()=>{
 let calls=0;
 const rows=Array.from({length:500},(_,i)=>({...paid,id:"p"+i}));
 const result=await readOwnRows({filter:async()=>{calls++;return {items:rows,has_more:false};}},"A",{},{pageSize:500});
 assert.equal(result.length,500);assert.equal(calls,1);
 await assert.rejects(readOwnRows({filter:async()=>[{...paid,organization_id:"B"}]},"A",{},{pageSize:500}),/inconsistente/);
});

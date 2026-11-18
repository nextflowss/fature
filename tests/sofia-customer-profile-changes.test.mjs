import test from "node:test";
import assert from "node:assert/strict";
import {handleCustomerIdentityMessage} from "../base44/functions/nexWhatsAppCommerce/customerIdentityChanges.mjs";

const org="store-a",oldPhone="5598999111122",newPhone="5598999222233";
const records=[{id:"customer-1",organization_id:org,phone:oldPhone,name:"Jacob",store_id:0,updated_date:"v1"}];
const addresses=[{id:"address-1",organization_id:org,contact_phone:oldPhone,customer_id:"customer-1",customer_name:"Jacob"}];
const challenges=[];
const rows=arr=>({items:arr.map(x=>({...x}))});
const svc={
 Customer:{
  filter:async q=>rows(records.filter(r=>r.organization_id===q.organization_id&&
   (q.phone?.$in?.includes(r.phone)||q.id===r.id))),
  updateMany:async(q,u)=>{const r=records.find(r=>r.id===q.id&&r.organization_id===q.organization_id&&r.phone===q.phone);
   if(!r)return {updated:0};Object.assign(r,u.$set);r.updated_date="v2";return {updated:1};}
 },
 CustomerAddress:{
  updateMany:async(q,u)=>{for(const a of addresses.filter(a=>a.organization_id===q.organization_id&&
   a.customer_id===q.customer_id&&(q.contact_phone===undefined||a.contact_phone===q.contact_phone)))
   Object.assign(a,u.$set);return {updated:1};}
 },
 CustomerPhoneChange:{
  create:async(payload)=>{const row={id:"challenge-"+(challenges.length+1),...payload,updated_date:"v1"};challenges.push(row);return row;},
  filter:async q=>rows(challenges.filter(r=>r.organization_id===q.organization_id&&r.new_phone===q.new_phone&&r.status===q.status)),
  updateMany:async(q,u)=>{const found=challenges.find(r=>r.id===q.id&&r.organization_id===q.organization_id&&r.status===q.status&&
   (q.attempts===undefined||r.attempts===q.attempts)&&(!q.updated_date||q.updated_date===r.updated_date));
   if(!found)return {updated:0};Object.assign(found,u.$set);found.updated_date="v2";return {updated:1};}
 }
};
const send=(phone,message,draft={},mode="live")=>handleCustomerIdentityMessage({
 svc,organizationId:org,phone,message,stage:"cart",draft,mode
});
test("nome so muda apos confirmacao da conversa verificada; cancelamento nao escreve",async()=>{
 const offered=await send(oldPhone,"corrigir meu nome para Jacob Moraes");
 assert.equal(offered.handled,true);
 assert.match(offered.result.reply,/CONFIRMAR/);
 assert.equal(records[0].name,"Jacob");
 const cancel=await send(oldPhone,"CANCELAR",offered.result.draft);
 assert.equal(cancel.result.draft.profile_change_pending,null);
 assert.equal(records[0].name,"Jacob");
 const request=await send(oldPhone,"alterar meu nome para Jacob Moraes");
 const approved=await send(oldPhone,"CONFIRMAR",request.result.draft);
 assert.match(approved.result.reply,/Pronto!/);
 assert.equal(records[0].name,"Jacob Moraes");
 assert.equal(addresses[0].customer_name,"Jacob Moraes");
});
test("troca de telefone exige confirmacao antiga e mensagem do novo numero com codigo",async()=>{
 const start=await send(oldPhone,"mudar meu telefone para "+newPhone);
 assert.match(start.result.reply,/CONFIRMAR/);
 assert.equal(records[0].phone,oldPhone);
 const verifiedOld=await send(oldPhone,"CONFIRMAR",start.result.draft);
 const code=verifiedOld.result.reply.match(/VINCULAR (\d{6})/);
 assert.ok(code);
 assert.equal(challenges.at(-1).status,"awaiting_new");
 const wrong=await send(newPhone,"VINCULAR 000000");
 assert.match(wrong.result.reply,/Código inválido/);
 assert.equal(challenges.at(-1).attempts,1);
 assert.equal(records[0].phone,oldPhone);
 const verifiedNew=await send(newPhone,"VINCULAR "+code[1]);
 assert.match(verifiedNew.result.reply,/associado ao seu cadastro/);
 assert.equal(records[0].phone,newPhone);
 assert.equal(addresses[0].contact_phone,newPhone);
 assert.equal(challenges.at(-1).status,"completed");
 const replay=await send(newPhone,"VINCULAR "+code[1]);
 assert.doesNotMatch(replay.result.reply,/associado ao seu cadastro/);
});
test("sem numero validado nao altera dados e o modo simulacao nunca escreve",async()=>{
 const invalid=await send(newPhone,"mudar meu telefone para 123");
 assert.match(invalid.result.reply,/número diferente e válido/);
 assert.equal(records[0].phone,newPhone);
 const testRequest=await send(newPhone,"mudar meu nome para Ana",{},"test");
 const simulated=await send(newPhone,"CONFIRMAR",testRequest.result.draft,"test");
 assert.match(simulated.result.reply,/simulad/i);
 assert.equal(records[0].name,"Jacob Moraes");
});

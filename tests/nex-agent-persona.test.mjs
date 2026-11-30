import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
 NEX_DEFAULTS,NEX_TONE_LABELS,nexName,nexSettings,nexGreeting,nexParseInstruction
} from "../src/components/delivery/nex/nexModel.mjs";
import {ownerAuthorized} from "../base44/functions/manageNex/tenantAuth.mjs";
const read=p=>fs.readFileSync(p,"utf8");
test("nome do atendente fica editável, mas rejeita código e nomes longos",()=>{
 assert.equal(nexName("Lia"),"Lia");
 assert.equal(nexName(" Ana  Clara "),"Ana Clara");
 assert.equal(nexName("<script>"),"");
 assert.equal(nexName("A"),"");
 assert.equal(nexName("A".repeat(50)),"");
});
test("configuração do primeiro acesso é validada no servidor",()=>{
 const valid=nexSettings({display_name:"Lia",tone:"natural",use_emojis:true,short_replies:true,whatsapp_phone:"(98) 99999-9999",greeting:"Oi!"});
 assert.equal(valid.display_name,"Lia");assert.equal(valid.whatsapp_phone,"98999999999");
 assert.throws(()=>nexSettings({...valid,tone:"unknown"}));
 assert.throws(()=>nexSettings({...valid,use_emojis:"false"}));
 assert.throws(()=>nexSettings({...valid,whatsapp_phone:"1234"}));
});
test("respostas de boas-vindas personalizadas revelam assistente virtual",()=>{
 for(const tone of ["natural","professional","casual"]){
  const msg=nexGreeting({...NEX_DEFAULTS,tone},"Dgustar");
  assert.match(msg,/assistente virtual/i);
  assert.match(msg,/Dgustar/);
 }
 assert.match(nexGreeting({...NEX_DEFAULTS,greeting:"Oi, tudo bem?"},"Dgustar"),/assistente virtual/);
});
test("Nex interpreta nome, tom, emojis e concisão sem aplicar diretamente",()=>{
 const interpreted=nexParseInstruction("Nex, de agora em diante seu nome será Lia. Quero respostas mais curtas, amigáveis e com poucos emojis.");
 assert.equal(interpreted.updates.display_name,"Lia");
 assert.equal(interpreted.updates.tone,"natural");
 assert.equal(interpreted.updates.short_replies,true);
 assert.equal(interpreted.updates.use_emojis,true);
 assert.equal(interpreted.rule,"","mudanças puramente estéticas não viram regras textuais contraditórias");
});
test("orientações para situações específicas são propostas como memória",()=>{
 const x=nexParseInstruction("Aprenda: quando um cliente pedir salgados para festa, pergunte o número de convidados e sugira os combos disponíveis.");
 assert.equal(Object.keys(x.updates).length,0);
 assert.match(x.rule,/quando um cliente/);
});
test("comandos de nome isolados não criam duplicação de regra",()=>{
 const r=nexParseInstruction("Seu nome agora é Lucas.");
 assert.equal(r.updates.display_name,"Lucas");
 assert.equal(r.rule,"");
 assert.equal(nexParseInstruction("Mude seu nome para Ana.").updates.display_name,"Ana");
});
test("comandos para retirar emojis e mudar para profissional são reconhecidos",()=>{
 const r=nexParseInstruction("Não use emojis e seja profissional");
 assert.equal(r.updates.use_emojis,false);
 assert.equal(r.updates.tone,"professional");
});
test("tom descontraído funciona com acento",()=>{
 assert.equal(nexParseInstruction("Fale de maneira mais descontraída").updates.tone,"casual");
});
test("mensagens de instrução muito extensas são rejeitadas",()=>{
 assert.throws(()=>nexParseInstruction("A".repeat(701)));
});
test("assistente não abre acesso para membro de outra empresa",async()=>{
 const client={asServiceRole:{entities:{
  TenantMembership:{filter:async q=>q.user_email==="dono@teste.com"?
    [{organization_id:"loja-A",user_email:"dono@teste.com",active:true,access_role:"owner"}]:[]},
  Tenant:{filter:async q=>q.organization_id==="loja-A"?[{organization_id:"loja-A",active:true}]:[]}
 }}};
 assert.equal(await ownerAuthorized(client,{role:"user",email:"dono@teste.com"},"loja-A"),true);
 assert.equal(await ownerAuthorized(client,{role:"user",email:"dono@teste.com"},"loja-B"),false);
 assert.equal(await ownerAuthorized(client,{role:"user",email:"outro@teste.com"},"loja-A"),false);
 assert.equal(await ownerAuthorized(client,{role:"admin"},"loja-A"),true);
});
test("entidades da memória só são acessíveis diretamente ao administrador global",()=>{
 const entities=["NexProfile","NexProposal","NexAdminMessage","NexConversation","NexConversationMessage"];
 for(const name of entities){
  const schema=JSON.parse(read("base44/entities/"+name+".jsonc"));
  assert.equal(schema.rls.read.user_condition.role,"admin");
  assert.equal(schema.rls.create.user_condition.role,"admin");
  assert.equal(schema.rls.update.user_condition.role,"admin");
  assert.equal(schema.properties.organization_id.type,"string");
 }
});
test("perguntas do administrador não viram instruções permanentes e evitam propostas simultâneas",()=>{
 const code=read("base44/functions/manageNex/entry.ts");
 assert.match(code,/const isInquiry=/);
 assert.match(code,/if\(isInquiry\)/);
 assert.match(code,/proposal:null/);
 assert.match(code,/pendingList\.some\(p=>Date\.parse\(p\.expires_at\)>Date\.now\(\)\)/);
});
test("a aprovação é verificada no backend e usa comparação de versão",()=>{
 const code=read("base44/functions/manageNex/entry.ts");
 assert.match(code,/ownerAuthorized\(base44,user,organization\)/);
 assert.match(code,/profile_revision/);
 assert.match(code,/updated_date:profile\.updated_date/);
 assert.match(code,/proposal\.state!=="pending"/);
 assert.match(code,/Date\.parse\(proposal\.expires_at\)<=Date\.now\(\)/);
 assert.match(code,/action==="confirm"/);
 assert.match(code,/action==="reject"/);
 assert.match(code,/request_id:requestId/);
 assert.match(code,/existingRules\.some\(rule=>rule\.id===proposal\.id\)/);
});
test("orientações são retidas sem apagar o histórico e podem ser desativadas",()=>{
 const code=read("base44/functions/manageNex/entry.ts");
 assert.match(code,/action==="disable_rule"/);
 assert.match(code,/active:false,disabled_by:actor/);
 assert.match(code,/revision:Number\(profile\.revision\|\|1\)\+1/);
 assert.doesNotMatch(code,/\.deleteMany\(/);
});
test("simulador recupera apenas o próprio histórico e respeita preços reais",()=>{
 const code=read("base44/functions/previewNex/entry.ts");
 assert.match(code,/ownerAuthorized\(base44,user,org\)/);
 assert.match(code,/conversation_id:conv\.id/);
 assert.match(code,/role:"customer"/);
 assert.match(code,/role:"assistant"/);
 assert.match(code,/Product\.filter\(\{organization_id:org,active:true\}/);
 assert.match(code,/requestOpenAI\(\{/);
 assert.match(code,/NEXTDELIVERY_OPENAI_API_KEY/);
 assert.doesNotMatch(code,/InvokeLLM/);
 const prompt=read("base44/functions/previewNex/openaiPrompt.mjs");
 assert.match(prompt,/não execute pedidos|Não crie pedidos|não confirme entrega/i);
});
test("WhatsApp tem estado consultado na UAZAPI sem envio automático de mensagens",()=>{
 const ui=read("src/components/delivery/nex/NexWhatsAppPanel.jsx");
 assert.match(ui,/Não conectado/);
 assert.match(ui,/Conectado/);
 assert.match(ui,/manageNexWhatsApp/);
 const backend=read("base44/functions/manageNexWhatsApp/entry.ts");
 assert.doesNotMatch(backend,/\/send\/text/);
 assert.match(backend,/agentRepliesEnabled:conn\?\.automation_mode==="live"/);
 assert.match(backend,/automation_mode:"test"/);
 assert.match(backend,/automation_mode:"off"/);
});
test("novo módulo usa elemento React no Dashboard, nunca invocação de componente com hooks como função",()=>{
 const dash=read("src/pages/Dashboard.jsx");
 assert.match(dash,/\{ id: "nex", label: "Nex IA"/);
 // O agente só pode montar o componente depois da confirmação do plano.
 assert.match(dash,/const agentActive=planAccess\.isSuccess&&!planAccess\.isError&&planAccess\.data\?\.agent_active===true/);
 assert.match(dash,/nav\.filter\(item=>item\.id!=="nex"\|\|agentActive\)/);
 assert.match(dash,/nex: \(\) => agentActive \? <SettingsErrorBoundary[^\n]*<NexPanel[^\n]*<\/SettingsErrorBoundary> : null/);
 assert.doesNotMatch(dash,/\bNexPanel\s*\(/);
 assert.match(dash,/<NexPanel organizationId=\{selectedOrganization\}/);
});

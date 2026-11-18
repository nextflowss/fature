import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("respostas WhatsApp e lembretes da Lia sempre desativam o preview de links",()=>{
 const source=fs.readFileSync("base44/functions/nexWhatsAppCommerce/entry.ts","utf8");
 const sends=source.match(/providerJson\(fetch,cfg\.baseUrl,"\/send\/text",\{/g)||[];
 assert.equal(sends.length,4,"cobertura deve incluir resposta anterior, inbox, lembrete e atualizações de status");
 const disabled=source.match(/linkPreview:false/g)||[];
 assert.equal(disabled.length,sends.length,"todos os envios precisam desativar a prévia");
 assert.doesNotMatch(source,/linkPreview:\s*(?:true|String\()/);
 assert.match(source,/text:cleaned\(answer\.reply,3500\),linkPreview:false/);
 assert.match(source,/text:cleaned\(reply\.reply,3500\),linkPreview:false/);
 assert.match(source,/number:session\.contact_key,text,linkPreview:false/);
});

// Nex IA configuration, shared by frontend preview and server-side validation.
export const NEX_DEFAULTS=Object.freeze({
 display_name:"Lia",tone:"natural",use_emojis:true,short_replies:true,greeting:"",
 whatsapp_phone:"",whatsapp_status:"not_connected",setup_completed:false
});
export const NEX_TONES=Object.freeze(["natural","professional","casual"]);
export const NEX_TONE_LABELS=Object.freeze({natural:"Natural e amigável",professional:"Profissional e objetivo",casual:"Descontraído e próximo"});
export const NEX_WA_STATUSES=Object.freeze(["not_connected","pending","connected","disconnected"]);
export function nexName(value){
 const text=String(value??"").trim().replace(/\s+/g," ");
 if(text.length<2||text.length>36||!/^[\p{L}][\p{L} .'-]*$/u.test(text))return "";
 return text;
}
export function nexSettings(value){
 const name=nexName(value?.display_name);
 if(!name)throw new Error("Escolha um nome com 2 a 36 caracteres.");
 if(!NEX_TONES.includes(value?.tone))throw new Error("Escolha um estilo de conversa válido.");
 if(typeof value?.use_emojis!=="boolean"||typeof value?.short_replies!=="boolean")throw new Error("Preferências inválidas.");
 const greeting=String(value?.greeting||"").trim();
 if(greeting.length>240)throw new Error("Mensagem inicial muito longa.");
 const phone=String(value?.whatsapp_phone||"").replace(/\D/g,"");
 if(phone && (phone.length<10||phone.length>15))throw new Error("Informe um número com DDD e DDI válidos.");
 return {display_name:name,tone:value.tone,use_emojis:value.use_emojis,short_replies:value.short_replies,greeting,whatsapp_phone:phone};
}
export function nexGreeting(profile,storeName="a loja"){
 const name=nexName(profile?.display_name)||NEX_DEFAULTS.display_name;
 const shop=String(storeName||"a loja").slice(0,80);
 if(profile?.greeting)return String(profile.greeting).slice(0,240);
 const smile=profile?.use_emojis===false?"":" 😊";
 if(profile?.tone==="professional")return "Olá! Sou "+name+", assistente virtual da "+shop+". Como posso ajudar com seu pedido?";
 if(profile?.tone==="casual")return "Oii!"+smile+" Eu sou "+name+", assistente virtual da "+shop+". O que você vai pedir hoje?";
 return "Oi!"+smile+" Eu sou "+name+", assistente virtual da "+shop+". Em que posso ajudar?";
}
export function nexParseInstruction(raw){
 const text=String(raw||"").trim().replace(/\s+/g," ");
 if(text.length<3||text.length>700)throw new Error("Envie uma orientação entre 3 e 700 caracteres.");
 // This proposes changes. Nothing is applied without explicit confirmation.
 const match=text.match(/(?:seu nome (?:vai ser|ser[aá]|agora [eé])|(?:vo[cêe]|tu) (?:vai se chamar|pode se chamar)|(?:te|se) chame|chame[- ]se)\s+([\p{L}][\p{L} '-]{1,35}?)(?=[.!?,;]|\s+e\s+(?:quero|prefiro|responda|use|não|nao)|$)/iu);
 const suggest={};
 if(match){
   const name=nexName(match[1]);
   if(name)suggest.display_name=name;
 }
 if(/\b(sem emojis?|n[aã]o (?:use|usar) emojis?|zero emojis?)\b/i.test(text))suggest.use_emojis=false;
 else if(/\b(poucos? emojis?|alguns? emojis?|com emojis?|emojis? moderadamente)\b/i.test(text))suggest.use_emojis=true;
 if(/\b(respostas? (?:mais )?(?:curtas?|breves?|objetivas?)|seja (?:mais )?(?:direto|objetivo)|responda de forma curta)\b/i.test(text))suggest.short_replies=true;
 else if(/\b(respostas? (?:mais )?(?:longas?|detalhadas?)|explique com mais detalhes)\b/i.test(text))suggest.short_replies=false;
 if(/\b(formal|profissional|institucional)\b/i.test(text))suggest.tone="professional";
 else if(/\b(descontra[ií]d|bem humorad|brincalh|informal)\b/i.test(text))suggest.tone="casual";
 else if(/\b(natural|amig[aá]vel|acolhedor|pr[oó]xim[oa])\b/i.test(text))suggest.tone="natural";
 // User-authored rules are permanently saved only for explicit lasting instructions
 // or when no named toggle/name was recognized.
 const durable=/\b(aprenda|lembre|sempre|nunca|jamais|quando|a partir de agora|de agora em diante|nas pr[oó]ximas|para os clientes|nos atendimentos)\b/i.test(text);
 const rule=durable || !Object.keys(suggest).length ? text : "";
 return {updates:suggest,rule};
}
export function nexSafePreview(text){
 return String(text||"").trim().slice(0,1500);
}

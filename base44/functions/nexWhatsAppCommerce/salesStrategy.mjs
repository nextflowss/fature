// Seller positioning derived solely from verified tenant data; never infer a
// shopper's age, gender, income, health, or real personal preferences.
const clip=(v,max=120)=>String(v||"").trim().slice(0,max);
const positive=p=>p?.active!==false&&p?.available!==false&&
 (!p?.paused_until||Date.parse(p.paused_until)<=Date.now())&&
 (p?.stock_enabled!==true||Number(p.stock_quantity||0)>0);
export const PUBLIC_ORIGIN="https://next-delivery.base44.app";
export function storeMenuUrl(store={}){
 const slug=clip(store.public_slug||store.slug,100);
 return /^[a-zA-Z0-9_-]{1,100}$/.test(slug)?PUBLIC_ORIGIN+"/"+encodeURIComponent(slug):"";
}
export function storeSalesBrief({store={},profile={},products=[],categories=[]}={}){
 const vertical=["food","retail","services"].includes(store.business_vertical)?store.business_vertical:"food";
 const available=products.filter(positive).filter(p=>Number.isFinite(Number(p.price))&&Number(p.price)>=0);
 const categoryMap=new Map(categories.filter(c=>c.active!==false).map(c=>[String(c.id),clip(c.name,70)]));
 const featured=available.filter(p=>p.featured===true).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)).slice(0,3);
 const categoriesAvailable=[...new Set(available.map(p=>categoryMap.get(String(p.category_id))).filter(Boolean))].slice(0,8);
 const intent=vertical==="food"?
  "Pessoas que querem escolher algo gostoso com praticidade, conferir sabores, entrega e retirada":
  vertical==="retail"?"Pessoas que procuram comparar produtos, utilidade e preço antes de comprar":
  "Pessoas que buscam conhecer serviços, valores e disponibilidade antes de agendar";
 const priorities=vertical==="food"?
  ["Priorize o link do cardápio","Descubra a preferência do cliente sem presumir gostos","Sugira bebida ou sobremesa cadastradas apenas quando fizer sentido","Ajude no WhatsApp se a pessoa preferir"]:
  vertical==="retail"?
  ["Priorize o link do catálogo","Pergunte o uso e as características desejadas","Sugira somente produtos complementares reais","Ajude a finalizar no canal disponível"]:
  ["Priorize o link de serviços","Entenda o serviço procurado","Esclareça duração e requisitos cadastrados","Não confirme agendamento sem registro da equipe"];
 return {
  name:clip(store.display_name||"loja",80),vertical,intent,
  categories:categoriesAvailable,
  featured:featured.map(p=>({name:clip(p.name,85),price:Number(p.price),description:clip(p.description,160)})),
  menuUrl:storeMenuUrl(store),priorities,
  approvedRules:(Array.isArray(profile.rules)?profile.rules:[]).filter(r=>r?.active!==false).slice(-15)
   .map(r=>clip(r.text,250))
 };
}
export function storeWelcome({store={},profile={},products=[],categories=[]}={}){
 const brief=storeSalesBrief({store,profile,products,categories});
 const agent=clip(profile.display_name||"Lia",36);
 const intro=clip(profile.greeting,230)||
  "Olá! 😊 Sou a *"+agent+"*, assistente da *"+brief.name+"*. Que bom ter você por aqui!";
 const noun=brief.vertical==="services"?"serviços":brief.vertical==="retail"?"catálogo":"cardápio";
 const lead=brief.menuUrl?"👉 *Veja nosso "+noun+":*\n"+brief.menuUrl:"";
 const help=brief.vertical==="services"?
  "Se preferir, posso te explicar nossas opções e ajudar por aqui mesmo no WhatsApp.":
  brief.vertical==="retail"?
  "Se preferir, posso te ajudar a escolher e fazer seu pedido aqui mesmo no WhatsApp.":
  "Se preferir, posso te ajudar a escolher e montar seu pedido aqui mesmo no WhatsApp.";
 const question=brief.vertical==="services"?
  "*Já sabe qual serviço procura ou prefere que eu te explique as opções?*":
  brief.vertical==="retail"?
  "*Já sabe o que procura ou prefere uma indicação?* 😊":
  "*Já sabe o que quer pedir ou prefere que eu te indique algo gostoso?* 😋";
 // The greeting is an invitation, not a catalog dump. Recommendations are
 // given on request and always backed by real available products.
 return [intro,lead,help,question].filter(Boolean).join("\n\n");
}

export function politeFollowUp({store={},session=null}={}){
 if(session?.stage&&session.stage!=="product")return "Oi! 😊 Seu pedido ficou em aberto. Posso ajudar a concluir? Se quiser continuar, seguimos de onde paramos, sem precisar repetir tudo.";
 const link=storeMenuUrl(store);
 const vertical=store.business_vertical||"food";
 const noun=vertical==="services"?"serviços":vertical==="retail"?"catálogo":"cardápio";
 const request=vertical==="services"?"me contar o serviço que procura e solicitar atendimento por aqui":
  vertical==="retail"?"escolher os produtos e fazer o pedido aqui no WhatsApp":
  "montar seu pedido por aqui mesmo, no WhatsApp";
 return [
  "Oi! 😊 Conseguiu finalizar sua escolha pelo link do nosso "+noun+"?",
  "Se tiver alguma dificuldade ou preferir, posso ajudar a "+request+".",
  link?"O link continua aqui: "+link:"",
  vertical==="services"?"É só me contar qual serviço deseja.":"É só me dizer o que gostaria de pedir."
 ].filter(Boolean).join("\n\n");
}

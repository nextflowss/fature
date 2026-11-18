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
 const intro=clip(profile.greeting,230)||"Olá! 😊 Eu sou a *"+agent+"*, assistente virtual da *"+brief.name+"*.";
 const headline=brief.vertical==="services"?"Conheça nossos serviços":brief.vertical==="retail"?"Confira nosso catálogo":"Veja nossas opções e faça seu pedido pelo cardápio";
 const lead=brief.menuUrl?"📲 *"+headline+":*\n"+brief.menuUrl:"";
 const teasers=products.filter(positive)
  .filter(p=>Number.isFinite(Number(p.price))&&Number(p.price)>=0)
  .sort((a,b)=>Number(b.featured===true)-Number(a.featured===true)||
    Number(a.sort_order||0)-Number(b.sort_order||0))
  .slice(0,3)
  .map(p=>"• "+clip(p.name,72)+" — "+new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(p.price)));
 const preview=teasers.length?"✨ *Algumas opções para você conhecer:*\n"+teasers.join("\n"):"";
 const question=brief.vertical==="services"?
  "Se quiser, também posso explicar os serviços por aqui. O que você procura?":
  brief.vertical==="retail"?
  "Se preferir, posso te ajudar a escolher pelo WhatsApp. O que está procurando?":
  "Se preferir, eu também posso montar o pedido com você aqui no WhatsApp. O que gostaria de pedir?";
 return [intro,lead,preview,question].filter(Boolean).join("\n\n");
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

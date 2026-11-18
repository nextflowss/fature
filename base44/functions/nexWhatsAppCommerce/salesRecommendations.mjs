// Consultative, catalog-grounded recommendations for a natural WhatsApp seller.
// Recommending never mutates the cart, claims popularity, or promises stock
// that has not been verified by the active product catalog.
const normalized=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().replace(/[!?.,;:]+/g," ").replace(/\s+/g," ").trim();
const money=n=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n);
const valid=p=>p?.active!==false&&p?.available!==false&&
 (!p.paused_until||!Number.isFinite(Date.parse(p.paused_until))||Date.parse(p.paused_until)<=Date.now())&&
 (p.stock_enabled!==true||Number(p.stock_quantity||0)>0)&&
 Number.isFinite(Number(p.price))&&Number(p.price)>=0;
const rank=p=>(Number(p?.featured===true)?-1000:0)+
 (Number.isFinite(Number(p?.sort_order))?Number(p.sort_order):100);
const kindOf=(product,categories)=>{
 const category=categories.find(c=>String(c.id)===String(product.category_id));
 const label=normalized((category?.name||"")+" "+(product.name||""));
 if(/\b(suco|sucos|bebida|bebidas|refrigerante|refrigerantes|refri|refri\s+lata|coca|guarana|agua|aguas|vitamina|vitaminas)\b/.test(label))return "beverage";
 if(/\b(doce|doces|sobremesa|sobremesas|pudim|pudins|brigadeiro|brigadeiros|bolo|bolos|torta|tortas|mousse|sorvete|sorvetes|acai|bombom|bombons)\b/.test(label))return "dessert";
 if(/\b(salgado|salgados|lanche|lanches|coxinha|coxinhas|pastel|pasteis|esfiha|esfihas|hamburguer|hamburgueres|sanduiche|sanduiches|pizza|pizzas|empada|empadas|quibe|kibe|pao\s+de\s+queijo|refeicao|refeicoes)\b/.test(label))return "savory";
 return "other";
};
export function isRecommendationRequest(input){
 const t=normalized(input);
 if(!t||t.length>200)return false;
 return /\b(?:me indica|me indique|me recomenda|me recomende|me sugere|me sugira|me surpreenda|me ajuda a escolher|pode indicar|pode recomendar|pode sugerir|tem alguma sugestao|tem uma sugestao|alguma sugestao|uma indicacao|uma recomendacao|qual voce indica|qual tu indica|qual voces indicam|qual voce recomenda|o que (?:voce|tu|voces)? ?(?:me )?(?:indica|recomenda|sugere)|o que e bom|nao sei o que pedir|nao sei o que escolher|estou sem ideia|to sem ideia|surpreende ai|me da uma dica)\b/.test(t);
}
function requestedKind(input){
 const t=normalized(input);
 if(/\b(suco|refrigerante|refri|bebida|coca|guarana)\b/.test(t))return "beverage";
 if(/\b(doce|sobremesa|bolo|pudim|torta)\b/.test(t))return "dessert";
 if(/\b(salgado|lanche|coxinha|pastel|sanduiche|hamburguer)\b/.test(t))return "savory";
 return "";
}
function isPossibleExtra(product,ctx){
 return (ctx.groups||[]).some(group=>group?.active!==false&&
  Array.isArray(group.product_ids)&&group.product_ids.some(id=>String(id)===String(product.id))&&
  (group.options||[]).some(opt=>opt?.active!==false&&Number(opt.price)>0));
}
function orderByPriority(items){
 return [...items].sort((a,b)=>rank(a)-rank(b)||String(a.name).localeCompare(String(b.name),"pt-BR"));
}
export function recommendationCandidates(input,ctx={},draft={}){
 const products=orderByPriority((Array.isArray(ctx.products)?ctx.products:[]).filter(valid));
 const categories=(Array.isArray(ctx.categories)?ctx.categories:[]).filter(c=>c.active!==false);
 const existing=new Set((draft.cart||[]).map(x=>String(x.product_id)));
 const options=products.filter(p=>!existing.has(String(p.id)));
 const kind=requestedKind(input);
 if(kind)return options.filter(p=>kindOf(p,categories)===kind).slice(0,3);
 const buckets={savory:[],dessert:[],beverage:[],other:[]};
 for(const product of options)buckets[kindOf(product,categories)].push(product);
 const selected=[];
 if(ctx.store?.business_vertical==="food"||!ctx.store?.business_vertical){
  // One example from each food group is more useful than repeating three
  // variants of the same product. Ignore empty groups.
  for(const group of ["savory","dessert","beverage"])if(buckets[group].length)selected.push(buckets[group][0]);
 }else for(const p of options.slice(0,3))selected.push(p);
 for(const product of options)if(selected.length<3&&!selected.some(p=>String(p.id)===String(product.id)))selected.push(product);
 return selected.slice(0,3);
}
export function recommendFromCatalog(input,ctx={},draft={}){
 const kind=requestedKind(input);
 const picks=recommendationCandidates(input,ctx,draft);
 const vertical=ctx.store?.business_vertical||"food";
 if(!picks.length)return kind?
  "No momento não encontrei opções desse tipo disponíveis no nosso "+(vertical==="food"?"cardápio":"catálogo")+". 😊 Quer que eu te mostre outras opções?":
  "Quero te ajudar a escolher! 😊 Nosso "+(vertical==="food"?"cardápio":"catálogo")+" ainda não tem opções disponíveis para indicar. Posso pedir à equipe que confirme as opções?";
 const lines=picks.map(product=>{
  const base=Number(product.price);
  const suffix=isPossibleExtra(product,ctx)?" (valor base; complementos podem ter acréscimo)":"";
  return "• *"+String(product.name).trim().slice(0,85)+"* — "+money(base)+suffix;
 });
 const intro=kind==="savory"?"Claro! 😊 Separei algumas opções salgadas do nosso cardápio:":
  kind==="dessert"?"Claro! 😊 Olha algumas opções doces do nosso cardápio:":
  kind==="beverage"?"Claro! 😊 Estas são algumas bebidas do nosso cardápio:":
  "Claro! 😊 Separei algumas opções do nosso "+(vertical==="food"?"cardápio":"catálogo")+":";
 const question=picks.length===1?"*Quer que eu adicione essa opção ao seu pedido?*":
  "*Qual dessas opções te chamou mais atenção?*";
 return [intro,lines.join("\n"),question].join("\n\n");
}

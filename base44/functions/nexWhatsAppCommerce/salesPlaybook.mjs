// Safe, catalog-driven selling helpers shared by the WhatsApp and preview flows.
// A suggestion is a real Product; never turn a complementary "upsell" option
// into an invented line item. No orders or prices are mutated here.
const normalized=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const money=value=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(value||0));
const classOf=(product,categories)=>{
 const category=categories.find(c=>String(c.id)===String(product.category_id));
 const name=normalized(product.name);
 const type=normalized(category?.name);
 if(/bebidas?|sucos?|refrigerantes?|refri|aguas?/.test(type)||/\b(suco|refri|refrigerante|coca|guarana|agua|mineral)\b/.test(name))return "beverage";
 if(/sobremesas?|doces?|bolos?|tortas?|sorvetes?/.test(type)||/\b(pudim|bolo|doce|torta|brigadeiro|sobremesa)\b/.test(name))return "dessert";
 return "other";
};
export function crossSellSuggestions(draft,ctx){
 const products=Array.isArray(ctx.products)?ctx.products:[];
 const categories=Array.isArray(ctx.categories)?ctx.categories:[];
 const cartIds=new Set((draft.cart||[]).map(i=>String(i.product_id)));
 const cartKinds=new Set(products.filter(p=>cartIds.has(String(p.id))).map(p=>classOf(p,categories)));
 const candidates=products.filter(p=>!cartIds.has(String(p.id)));
 const ordered=(kind)=>{
  const list=candidates.filter(p=>classOf(p,categories)===kind);
  list.sort((a,b)=>Number(b.featured===true)-Number(a.featured===true)||
   Number(/\b(suco|refri|pudim|bolo de pote)\b/.test(normalized(b.name)))-
   Number(/\b(suco|refri|pudim|bolo de pote)\b/.test(normalized(a.name)))||
   Number(a.price||0)-Number(b.price||0));
  return list[0]||null;
 };
 if(ctx.store?.business_vertical==="services")return {beverage:null,dessert:null,other:null};
 const beverage=cartKinds.has("beverage")?null:ordered("beverage");
 const dessert=cartKinds.has("dessert")?null:ordered("dessert");
 const fallback=products.find(p=>p.featured===true&&!cartIds.has(String(p.id))&&!([beverage?.id,dessert?.id].includes(p.id)))||null;
 return {beverage,dessert,other:beverage||dessert?null:fallback};
}
export function crossSellPrompt(offer,profile={}){
 const {beverage,dessert,other}=offer;
 const emoji=profile.use_emojis===false?"":" 😊";
 if(beverage&&dessert)return "Para acompanhar, posso sugerir *"+beverage.name+"* ("+money(beverage.price)+
  ") e *"+dessert.name+"* ("+money(dessert.price)+")?"+emoji+
  "\n\nVocê prefere *a bebida*, *a sobremesa*, *os dois* ou seguimos *sem adicionais*?";
 const item=beverage||dessert||other;
 return item?"Quer acrescentar *"+item.name+"* ("+money(item.price)+") para acompanhar?"+emoji+
  "\nSe não quiser, é só me dizer *sem adicionais*.":"";
}

export function selectCrossSell(text,offer){
 const t=normalized(text);
 if(/^(0|nao|n|sem|dispenso|sem extras|sem adicionais|nao obrigado|agora nao|pular|seguir|pode fechar)$/.test(t))return [];
 const a=offer.beverage,b=offer.dessert,c=offer.other;
 if(a&&b){
  if(/^(3|os dois|ambos|os 2|bebida e sobremesa|quero os dois|pode botar os dois)$/.test(t))return [a,b];
  if(/^(1|sim|s|quero|bebida|a bebida|so a bebida|só a bebida)$/.test(t)||t===normalized(a.name)||t==="quero "+normalized(a.name))return [a];
  if(/^(2|sobremesa|a sobremesa|so a sobremesa|só a sobremesa)$/.test(t)||t===normalized(b.name)||t==="quero "+normalized(b.name))return [b];
  return null;
 }
 const single=a||b||c;
 if(!single)return [];
 if(/^(sim|s|1|quero|adicionar|pode|isso)$/.test(t)||t===normalized(single.name))return [single];
 return null;
}
export function flavorMilkPair(groups){
 if(groups.length!==2)return false;
 return groups.every(g=>Number(g.min_select??0)===1&&Number(g.max_select??1)===1)&&
  groups.some(g=>/\bsabor(?:es)?\b/.test(normalized(g.name)))&&
  groups.some(g=>/\bleite\b/.test(normalized(g.name)));
}
function matchesOption(text,option){
 const name=normalized(option.name);
 return Boolean(name&&(" "+normalized(text)+" ").includes(" "+name+" "));
}
export function flavorMilkPrompt(groups,profile={},selections=[]){
 const flavor=groups.find(g=>/sabor/.test(normalized(g.name)));
 const milk=groups.find(g=>/leite/.test(normalized(g.name)));
 const flavorText=flavor.options.filter(o=>o.active!==false&&(!o.paused_until||Date.parse(o.paused_until)<=Date.now()))
  .map(o=>String(o.name)+(Number(o.price)>0?" (+"+money(o.price)+")":"")).join(", ");
 const milkText=milk.options.filter(o=>o.active!==false).map(o=>o.name).join(" / ");
 const exampleFlavor=(flavor.options||[]).find(o=>o.active!==false&&(!o.paused_until||Date.parse(o.paused_until)<=Date.now()))?.name||"";
 const selected=(g)=>{const recorded=selections.find(x=>String(x.group_id)===String(g.id));return (g.options||[]).find(o=>recorded?.option_ids?.includes(String(o.id)))?.name||"";};
 const chosenFlavor=selected(flavor),chosenMilk=selected(milk);
 const friendly=profile.use_emojis===false?"":" 😊";
 if(chosenFlavor&&!chosenMilk)return "Perfeito, o suco vai ser de *"+chosenFlavor+"*. Prefere *com leite* ou *sem leite*?"+friendly;
 if(!chosenFlavor&&chosenMilk)return "Anotei o preparo *"+chosenMilk+"*. Qual sabor você prefere?"+friendly+"\n"+flavorText;
 if(profile.tone==="casual")return "Qual *sabor* você prefere para o suco?"+friendly+"\nTemos: "+flavorText+".\nE prefere *com leite* ou *sem leite*? Pode me dizer tudo junto.";
 return "Para o suco, qual *sabor* você prefere?"+friendly+"\n*Sabores:* "+flavorText+
  "\nVocê prefere *com leite* ou *sem leite*?"+(exampleFlavor?" Pode responder junto, como *"+exampleFlavor+" com leite*.":"");
}
export function parseFlavorMilk(text,groups,existingSelections=[]){
 if(!flavorMilkPair(groups))return null;
 const answer=[];
 for(const group of groups){
  if(existingSelections.some(s=>String(s.group_id)===String(group.id)))continue;
  const choices=(group.options||[]).filter(o=>o.active!==false&&(!o.paused_until||Date.parse(o.paused_until)<=Date.now()))
   .filter(o=>matchesOption(text,o));
  if(choices.length!==1)return {error:/leite/.test(normalized(group.name))?"Só falta me dizer se prefere *com leite* ou *sem leite*. 😊":"Qual sabor você prefere? Pode me dizer só o sabor."};
  answer.push({group_id:String(group.id),option_ids:[String(choices[0].id)]});
 }
 return {selections:answer};
}
export function confirmedOrderMessage(draft,ctx,created){
 const quote=ctx.quote(draft,ctx);
 const preparing=created?.status==="preparing";
 const status=preparing?"✅ *Pedido aceito e em preparação!*":
  "✅ *Pedido registrado com sucesso!*";
 const details=quote.items.map(item=>{
  const extras=(item.selected_complements||[]).flatMap(g=>(g.options||[]).map(o=>o.name));
  return "• *"+item.quantity+"x "+item.name+"*"+(extras.length?"\n  "+extras.join(", "):"")+" — "+money(item.total);
 });
 const channel=draft.channel==="delivery"?
  "🛵 *Entrega:* "+draft.street+", "+draft.number+" — "+draft.district+(draft.reference?" ("+draft.reference+")":""):
  "🏪 *Retirada:* na loja"+(ctx.store?.address_street?", "+ctx.store.address_street+", "+(ctx.store.address_number||""):"");
 const total=Number(created?.total);
 const finalTotal=Number.isFinite(total)&&total>=0?total:quote.total;
 return [
  status,
  "🧾 *Comanda #"+String(created?.order_number||created?.order_id||"").slice(-10)+"*",
  "",...details,"",
  "*Subtotal:* "+money(quote.subtotal),
  "*Entrega:* "+money(quote.fee||0),
  "*Total: "+money(finalTotal)+"*",
  "",channel,"*Nome:* "+draft.name,
  "*Pagamento:* "+draft.payment+(draft.payment==="Dinheiro"&&draft.change_for?" (troco para "+money(draft.change_for)+")":""),
  created?.estimated_delivery_time?"*Previsão informada pela loja:* "+String(created.estimated_delivery_time).slice(0,60):"",
  preparing?"🍽️ Seu pedido já foi aceito pela equipe.":"⏳ Aguardando aceite da loja para iniciar o preparo.",
  "Pagamento ainda não confirmado.",
  "Obrigada pela preferência! 😊"
 ].filter(x=>x!==undefined&&x!==null).join("\n").trim();
}

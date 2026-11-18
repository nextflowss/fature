// Safe, catalog-driven selling helpers shared by the WhatsApp and preview flows.
// A suggestion is a real Product; never turn a complementary "upsell" option
// into an invented line item. No orders or prices are mutated here.
import {sellableCatalog,isOptionAvailable} from "./catalogRules.mjs";
const normalized=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const money=value=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(value||0));
const classOf=(product,categories)=>{
 const category=categories.find(c=>String(c.id)===String(product.category_id));
 const name=normalized(product.name),type=normalized(category?.name);
 if(/bebidas?|sucos?|refrigerantes?|refri|aguas?/.test(type)||/\b(suco|refri|refrigerante|coca|guarana|agua|mineral)\b/.test(name))return "beverage";
 if(/sobremesas?|doces?|bolos?|tortas?|sorvetes?|acai|mousses?|pudins?/.test(type)||/\b(pudim|bolo|doce|torta|brigadeiro|sobremesa|mousse|sorvete|acai)\b/.test(name))return "dessert";
 if(/salgados?|lanches?|pasteis?|pastel|coxinha|hamburguer|sanduiches?|esfihas?|pizzas?|refeicoes?|pratos?/.test(type)||
  /\b(coxinha|pastel|salgado|hamburguer|sanduiche|esfiha|pizza|empada|quibe|kibe|tapioca|pao de queijo)\b/.test(name))return "savory";
 return "other";
};
const beverageType=p=>/\b(refrigerante|refri|coca|guarana|pepsi|sprite|fanta|soda)\b/.test(normalized(p.name))?"soda":
 /\b(suco|natural|vitamina)\b/.test(normalized(p.name))?"juice":"other";
export function crossSellSuggestions(draft,ctx){
 const products=sellableCatalog(ctx.products||[],ctx.categories||[]);
 const categories=Array.isArray(ctx.categories)?ctx.categories:[];
 const cartIds=new Set((draft.cart||[]).map(i=>String(i.product_id)));
 const cartKinds=new Set(products.filter(p=>cartIds.has(String(p.id))).map(p=>classOf(p,categories)));
 const candidates=products.filter(p=>!cartIds.has(String(p.id)));
 const sweetOnly=cartKinds.has("dessert")&&!cartKinds.has("savory");
 const anyFood=cartKinds.has("dessert")||cartKinds.has("savory");
 const ordered=(kind)=>{
  const list=candidates.filter(p=>classOf(p,categories)===kind);
  list.sort((a,b)=>{
   const beverageRank=p=>kind==="beverage"?
    (beverageType(p)==="soda"?0:beverageType(p)==="juice"?1:2):0;
   return beverageRank(a)-beverageRank(b)||
    Number(b.featured===true)-Number(a.featured===true)||
    Number(a.sort_order||0)-Number(b.sort_order||0)||
    Number(a.price||0)-Number(b.price||0);
  });
  return list[0]||null;
 };
 if(ctx.store?.business_vertical==="services"||!(draft.cart||[]).length)return {beverage:null,dessert:null,other:null};
 if(ctx.store?.business_vertical==="food"||anyFood){
  const beverage=cartKinds.has("beverage")?null:ordered("beverage");
  const beverageAlt=beverage&&!sweetOnly?candidates.filter(p=>
   classOf(p,categories)==="beverage"&&beverageType(p)==="juice"&&String(p.id)!==String(beverage.id))
   .sort((a,b)=>Number(b.featured===true)-Number(a.featured===true)||Number(a.sort_order||0)-Number(b.sort_order||0))[0]||null:null;
  // A sweet-only basket needs a drink, not another dessert.
  const dessert=cartKinds.has("dessert")?null:ordered("dessert");
  return {beverage,beverageAlt,dessert:sweetOnly?null:dessert,other:null};
 }
 const fallback=candidates.find(p=>p.featured===true)||null;
 return {beverage:null,dessert:null,other:fallback};
}
export function crossSellPrompt(offer,profile={}){
 const {beverage,beverageAlt,dessert,other}=offer;
 const emoji=profile.use_emojis===false?"":" 😊";
 if(beverage&&beverageAlt&&dessert)return "Para acompanhar, temos *"+beverage.name+"* ("+money(beverage.price)+") ou *"+beverageAlt.name+"* ("+money(beverageAlt.price)+") e, de sobremesa, *"+dessert.name+"* ("+money(dessert.price)+")."+emoji+"\nQuer acrescentar a bebida, a sobremesa ou ambos?";
 if(beverage&&beverageAlt)return "Para acompanhar, prefere *"+beverage.name+"* ("+money(beverage.price)+") ou *"+beverageAlt.name+"* ("+money(beverageAlt.price)+")?"+emoji;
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
 const a=offer.beverage,b=offer.dessert,c=offer.other,alt=offer.beverageAlt;
 if(alt){
  const wantsJuice=/\b(suco|natural)\b/.test(t)||t.includes(normalized(alt.name));
  const wantsSoda=/\b(refri|refrigerante|coca|guarana|fanta|pepsi)\b/.test(t);
  const wantsDessert=b&&(/\b(sobremesa|doce|pudim|bolo|torta|brigadeiro)\b/.test(t)||t.includes(normalized(b.name)));
  if(wantsJuice&&!wantsSoda)return [alt,...(wantsDessert?[b]:[])];
  if(wantsSoda&&!wantsJuice)return [a,...(wantsDessert?[b]:[])];
  if(t==="quero suco e sobremesa"||t==="suco e sobremesa")return [alt,b].filter(Boolean);
 }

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
 const flavorOptions=(flavor?.options||[]).filter(isOptionAvailable);
 const milkOptions=(milk?.options||[]).filter(isOptionAvailable);
 if(!flavorOptions.length||!milkOptions.length)
  return "Uma das opções de preparo deste produto está temporariamente indisponível. A loja precisa confirmar as alternativas.";
 const flavorText=flavorOptions
  .map(o=>String(o.name)+(Number(o.price)>0?" (+"+money(o.price)+")":"")).join(", ");
 const milkNames=milkOptions.map(o=>String(o.name));
 const milkPrompt=milkNames.length===1?
  "A opção de preparo disponível é *"+milkNames[0]+"*.":
  "Você prefere "+milkNames.map(x=>"*"+x+"*").join(" ou ")+"?";
 const exampleFlavor=flavorOptions[0]?.name||"";
 const exampleMilk=milkNames[0]||"";
 const selected=(g)=>{const recorded=selections.find(x=>String(x.group_id)===String(g.id));
  return (g.options||[]).find(o=>isOptionAvailable(o)&&recorded?.option_ids?.includes(String(o.id)))?.name||"";};
 const chosenFlavor=selected(flavor),chosenMilk=selected(milk);
 const friendly=profile.use_emojis===false?"":" 😊";
 if(chosenFlavor&&!chosenMilk)return "Perfeito, o suco vai ser de *"+chosenFlavor+"*. "+milkPrompt+friendly;
 if(!chosenFlavor&&chosenMilk)return "Anotei o preparo *"+chosenMilk+"*. Qual sabor você prefere?"+friendly+"\n"+flavorText;
 if(profile.tone==="casual")return "Qual *sabor* você prefere para o suco?"+friendly+
  "\nTemos: "+flavorText+".\n"+milkPrompt+" Pode me dizer tudo junto.";
 return "Para o suco, qual *sabor* você prefere?"+friendly+"\n*Sabores:* "+flavorText+
  "\n"+milkPrompt+(exampleFlavor&&exampleMilk?" Pode responder junto, como *"+exampleFlavor+" "+exampleMilk.toLowerCase()+"*.":"");
}
export function parseFlavorMilk(text,groups,existingSelections=[]){
 if(!flavorMilkPair(groups))return null;
 const answer=[];
 for(const group of groups){
  if(existingSelections.some(s=>String(s.group_id)===String(group.id)))continue;
  const choices=(group.options||[]).filter(isOptionAvailable)
   .filter(o=>matchesOption(text,o));
  if(choices.length!==1)return {error:/leite/.test(normalized(group.name))?"Só falta me dizer se prefere *com leite* ou *sem leite*. 😊":"Qual sabor você prefere? Pode me dizer só o sabor."};
  answer.push({group_id:String(group.id),option_ids:[String(choices[0].id)]});
 }
 return {selections:answer};
}
export function confirmedOrderMessage(draft,ctx,created){
 const quote=ctx.quote(draft,ctx);
 const preparing=created?.status==="preparing";
 const total=Number(created?.total);
 const finalTotal=Number.isFinite(total)&&total>=0?total:quote.total;
 const identifier=String(created?.order_number||created?.order_id||"").slice(-10);
 const ticket=Number(created?.ticket_number);
 const channel=draft.channel==="delivery"?
  "🛵 *Entrega:* "+draft.street+", "+draft.number+" — "+draft.district:
  "🏪 *Retirada:* na loja"+(ctx.store?.address_street?", "+ctx.store.address_street+", "+(ctx.store.address_number||""):"");
 return [
  preparing?"✅ *Pedido aceito e em preparação!*":"✅ *Pedido registrado com sucesso!*",
  Number.isSafeInteger(ticket)&&ticket>0?"🎫 *Senha "+ticket+"*":"",
  "🧾 Comanda #"+identifier,
  "",
  "💰 *Total: "+money(finalTotal)+"*",
  "💳 "+draft.payment+": "+(draft.payment==="Dinheiro"?"a pagar na entrega/retirada":"pagamento ainda não confirmado"),
  channel,
  created?.estimated_delivery_time?"🕒 *Previsão informada:* "+String(created.estimated_delivery_time).slice(0,60):"",
  preparing?"🍽️ A loja aceitou seu pedido.":"⏳ Aguardando aceite da loja.",
  "",
  "Vou avisar quando o status mudar! 😊"
 ].filter(Boolean).join("\n").trim();
}

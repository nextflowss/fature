// Pure WhatsApp commerce assistant: all monetary values come from persisted products.
// This module never creates orders, modifies prices or communicates with UAZAPI.
import { priceCart, OrderValidationError } from "./pricing.mjs";
import { sellableCatalog, isComplementAvailable, isOptionAvailable } from "./catalogRules.mjs";
import { effectiveChannels } from "./availabilityRules.mjs";
import {findRequestedProducts,findDetailedRequestedProducts} from "./conversationIntent.mjs";
import {colaVariant,colaQuestion} from "./beverageCatalogAlias.mjs";
import {extractVerifiedStreet} from "./checkoutFacts.mjs";
import {matchRegisteredDeliveryZone} from "./deliveryZoneNames.mjs";
import {nameFromText,isPlausibleName,cashTenderAmount} from "./checkoutConversationPolicy.mjs";
import {declineExtraItems,finishCartIntent} from "./salesConversationSkill.mjs";
import {warmReply} from "./conversationVoice.mjs";
import {storeWelcome,storeMenuUrl} from "./salesStrategy.mjs";
import {crossSellSuggestions,crossSellPrompt,selectCrossSell,flavorMilkPair} from "./salesPlaybook.mjs";
import {defaultJuicePreparation} from "./juicePreparationLearning.mjs";
import {orderItemLines,orderDeliveryAddress} from "./orderMessageFormat.mjs";
import {compactItemLine} from "./itemDisplay.mjs";

const money = value => new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(value||0));
export const normalizeText = value => String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const normalizeOptionAnswer=value=>normalizeText(value).replace(/\bc\s*\/\s*leite\b/g,"com leite").replace(/\bs\s*\/\s*leite\b/g,"sem leite");
const clean = (v,n=160)=>String(v??"").trim().slice(0,n);
const isYes = text=>/^(sim|s|1|quero|adicionar|pode|isso|ok|confirma|confirmar|fechar pedido|fechar)$/i.test(normalizeText(text));
const isNo = text=>/^(nao|n|2|pular|sem|dispenso|agora nao|sem complemento|sem adicionais)$/i.test(normalizeText(text));
const validMoney = value => Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=100000;
const line = arr=>arr.filter(Boolean).join("\n");

export function shouldUseOpenAI(stageBefore,turn,incoming){
 // AI is a fallback for open-ended questions, never a checkout decision maker.
 const stage=String(stageBefore||"start");
 const message=normalizeText(incoming).slice(0,350);
 if(!["start","product","cart"].includes(stage)||turn?.shouldCreate===true)return false;
 const isQuestion=/\?|^(qual|quais|o que|como|voce|me indica|me recomenda|tem alguma sugestao|sugere)/.test(message);
 const guidedMiss=/^Não encontrei (?:esse item|essa opção)/.test(String(turn?.reply||""))||
   String(turn?.reply||"").startsWith("Quer *adicionar* algum produto");
 return isQuestion&&guidedMiss&&["product","cart"].includes(turn?.stage);
}

export function greetingIntent(value){
 const t=normalizeText(value).replace(/[!?.,;:]+/g," ").replace(/\s+/g," ").trim();
 return new Set(["oi","oie","ola","alo","ei","e ai","eae","e ai tudo bem","opa","hey","hello","bom dia","boa tarde","boa noite","tudo bem","oi bom dia","oi boa tarde","oi boa noite","ola bom dia","ola boa tarde","ola boa noite"]).has(t);
}
export function catalogIntent(value,vertical="food"){
 const t=normalizeText(value).replace(/[!?.,;:]+/g," ").trim();
 if(t.length>90)return false;
 const common=/^(?:me (?:manda|mostra|envia) (?:o |a )?|quero (?:ver |o |a )?|ver |mostra (?:o |a )?)?(?:menu|cardapio|catalogo|vitrine|produtos|precos|lista de produtos|itens)(?: por favor)?$/;
 if(common.test(t))return true;
 if(vertical==="services")return /^(?:agendar|agenda|servico|servicos|quero agendar|marcar horario|horarios disponiveis|tabela de servicos|corte|barbearia|salao)$/.test(t);
 if(vertical==="retail")return /^(?:entrega|delivery|frete|roupa|roupas|perfumes|perfume|comprar|tenho interesse|catalogo virtual)$/.test(t);
 return /^(?:delivery|entrega|lanches|salgados|pizzas|pizza|combos|fazer pedido|pedir comida|pedidos)$/.test(t);
}
export function freshDraft(){
 return {cart:[],pending:null,complement_index:0,channel:"",zone_id:"",district:"",street:"",number:"",
  reference:"",name:"",payment:"",change_for:0,cash_change_answered:false,upsell_shown:false,upsell_id:"",upsell_queue:[],upsell_return_to_checkout:false,queued_products:[],request_id:""};
}
export function publicCatalog(products=[],categories=[]){
 return sellableCatalog(products,categories)
  .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.name||"").localeCompare(String(b.name||""),"pt-BR"));
}
export function activeGroups(groups,productId){
 return groups.filter(g=>isComplementAvailable(g)&&!/^upsell\b/i.test(String(g.name||""))&&Array.isArray(g.product_ids)&&g.product_ids.map(String).includes(String(productId)))
  .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0));
}
function itemChoiceGroups(groups,productId){
 const ordered=activeGroups(groups,productId);
 // Flavor first even if a store's group sort order puts milk ahead.
 return flavorMilkPair(ordered)?ordered.sort((a,b)=>
  Number(/sabor/i.test(b.name))-Number(/sabor/i.test(a.name))):ordered;
}
export function activeOptions(group){
 return (Array.isArray(group?.options)?group.options:[]).filter(isOptionAvailable)
  .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0));
}
function offeredProducts(products){
 return products.slice(0,6);
}
export function presentProducts(products,profile={},store={}){
 const message=storeWelcome({store,profile,products});
 return products.length?message:message+"\n\nAs opções estão sendo atualizadas. Posso pedir que a equipe confirme a disponibilidade.";
}

function parseQuantity(text){
 const t=normalizeText(text);
 const match=t.match(/(?:^|\s)(\d{1,2})\s*(?:x|unidades?|unds?|de\s+)?\s*(?=[^\d]|$)/);
 if(match&&Number(match[1])>0&&Number(match[1])<=30)return Number(match[1]);
 if(/\b(dois|duas)\b/.test(t))return 2;
 if(/\btres\b/.test(t))return 3;
 return 1;
}
export function findProduct(text,products){
 const normalized=normalizeText(text);
 if(!normalized||products.length===0)return null;
 // Only interpret a bare number as an index into the displayed first page.
 if(/^\d{1,2}$/.test(normalized)){
  const i=Number(normalized)-1;
  return offeredProducts(products)[i]||null;
 }
 const names=products.map(p=>({p,n:normalizeText(p.name)})).filter(p=>p.n.length>=3);
 const exact=names.find(x=>x.n===normalized);
 if(exact)return exact.p;
 const matches=names.filter(x=>normalized.includes(x.n)).sort((a,b)=>b.n.length-a.n.length);
 if(matches[0])return matches[0].p;
 // Allow a longer product name that explicitly begins with the typed phrase.
 if(normalized.length>=4){
  const partials=names.filter(x=>x.n.includes(normalized)).sort((a,b)=>a.n.length-b.n.length);
  if(partials.length===1)return partials[0].p;
 }
 return null;
}
export function parseOptionSelection(text,group){
 const value=normalizeOptionAnswer(text);
 const coke=colaVariant(group,text);
 if(coke){
  if(coke.ambiguous)return {error:colaQuestion(group,text)};
  return {ids:[coke.id]};
 }
 const options=activeOptions(group);
 const min=Number(group.min_select??0);
 const max=Number(group.max_select??1);
 // A displayed numeric choice takes priority over the legacy "2 = no".
 if(min===0&&((isNo(value)&&!(value==="2"&&options[1]))||value==="0"||value==="sem extras"))return {ids:[]};
 const exact=options.find(o=>normalizeText(o.name)===value);
 if(exact)return {ids:[String(exact.id)]};
 const parts=value.split(/,|\s+e\s+/).map(x=>x.trim()).filter(Boolean);
 // Keep full multi-word option names (e.g., "Frango com Catupiry") intact.
 if(parts.length===0)return {error:"Escolha uma opção válida."};
 const ids=[];
 for(const part of parts){
  let opt=null;
  if(/^\d{1,2}$/.test(part))opt=options[Number(part)-1];
  else if(part.length>=3){
   const exactOption=options.find(row=>normalizeText(row.name)===part);
   const matches=options.filter(row=>normalizeText(row.name).includes(part));
   opt=exactOption||(matches.length===1?matches[0]:null);
  }
  if(!opt)return {error:"Escolha usando os números apresentados."};
  if(ids.includes(String(opt.id)))return {error:"Você selecionou o mesmo complemento duas vezes."};
  ids.push(String(opt.id));
 }
 if(ids.length<min||ids.length>max)return {error:"Escolha entre "+min+" e "+max+" opções."};
 return {ids};
}
// Read modifiers only from the text next to THIS product in a multi-item request.
// Auto-select only a unique active mandatory option from the actual store menu.
function prefillSingleOption(group,detail){
 if(!detail||Number(group.min_select??0)!==1||Number(group.max_select??1)!==1)return null;
 const text=normalizeOptionAnswer(detail).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
 const available=activeOptions(group);
 if(!text||!available.length)return null;
 const coke=colaVariant(group,detail);
 if(coke)return coke.ambiguous?null:{group_id:String(group.id),option_ids:[coke.id]};
 const field=normalizeText(group.name);
 if(/\bleite\b/.test(field)||available.some(o=>normalizeText(o.name)==="com leite")){
  const choice=/\bsem leite\b/.test(text)?"sem leite":/\bcom leite\b/.test(text)?"com leite":"";
  if(!choice)return null;
  const selected=available.filter(o=>normalizeText(o.name)===choice);
  return selected.length===1?{group_id:String(group.id),option_ids:[String(selected[0].id)]}:null;
 }
 const concise=available.filter(o=>{
  const prefix=normalizeText(o.name).split(/\s+/).slice(0,3).join(" ");
  return prefix.length>=7&&(" "+text+" ").includes(" "+prefix+" ");
 });
 if(concise.length===1)return {group_id:String(group.id),option_ids:[String(concise[0].id)]};
 const quoted=available.filter(o=>(" "+text+" ").includes(" "+normalizeText(o.name)+" "));
 if(quoted.length===1)return {group_id:String(group.id),option_ids:[String(quoted[0].id)]};
 if(quoted.length>1)return null;
 const tokens=new Set(text.split(" ").filter(w=>w.length>=4));
 const ignored=new Set(["com","sem","leite","carne","recheio","extra","sabor","escolha","natural","preparo"]);
 const matches=available.filter(option=>normalizeText(option.name).split(/\s+/).some(word=>
  word.length>=4&&!ignored.has(word)&&tokens.has(word)));
 return matches.length===1?{group_id:String(group.id),option_ids:[String(matches[0].id)]}:null;
}
function inferProductSelections(groups,detail){
 if(!detail)return [];
 return groups.map(g=>prefillSingleOption(g,detail)).filter(Boolean);
}

export function isVerifiedPendingSelection(stage,draft,message,rawContext={}){
 if(!["complement","complement_pair"].includes(stage)||!draft?.pending?.product_id||
  /\?/.test(String(message||""))||/^(quanto|qual|quais|tem|voces tem|voce tem)\b/i.test(normalizeText(message)))return false;
 const groups=itemChoiceGroups(rawContext.groups||[],draft.pending.product_id);
 const selected=new Set((draft.pending.selections||[]).map(x=>String(x.group_id)));
 const target=stage==="complement"?
  groups[Number(draft.complement_index)||0]:groups.find(g=>!selected.has(String(g.id)));
 if(!target||selected.has(String(target.id)))return false;
 const auto=prefillSingleOption(target,message);
 if(auto?.option_ids?.length)return true;
 const parsed=parseOptionSelection(message,target);
 return Boolean(parsed?.ids&&parsed.ids.length>=Number(target.min_select||0));
}

export function presentGroup(group,profile={},hint="",productName=""){
 const cola=colaQuestion(group,hint);
 if(cola)return cola;
 const opts=activeOptions(group),min=Number(group.min_select??0),max=Number(group.max_select??1);
 if(!opts.length)return "Essa opção não está disponível agora. Posso te ajudar com outra escolha?";
 const show=o=>"*"+o.name+"*"+(Number(o.price)>0?" (+"+money(o.price)+")":"");
 const title=String(group.name||"Opções").replace(/[!?]+$/,"").trim();
 const flavor=/sabor/i.test(normalizeText(title)),milk=/leite/i.test(normalizeText(title));
 const product=String(productName||"").trim();
 const heading=flavor&&product?"Sabor de "+product:milk&&product?"Preparo de "+product:title;
 const friendly=profile.use_emojis===false?"":" 😊";
 // These are short preparation preferences, not another product/menu:
 // ask one natural question without an extra group heading.
 // Use actual options, not the merchant's group title: some stores call
 // this group merely "Preparo de Sucos Naturais".
 if(min===1&&max===1&&opts.length===2){
  const withMilk=opts.find(o=>normalizeText(o.name)==="com leite");
  const withoutMilk=opts.find(o=>normalizeText(o.name)==="sem leite");
  if(withMilk&&withoutMilk){
   const extra=Number(withMilk.price)>0?" (+"+money(withMilk.price)+")":"";
   const withoutExtra=Number(withoutMilk.price)>0?" (+"+money(withoutMilk.price)+")":"";
   const question=/\bsuco/.test(normalizeText(product))?"Qual preparo do seu suco?":"Qual preparo você prefere?";
   return question+"\n\n*C/ Leite*"+extra+"\n*S/ Leite*"+withoutExtra;
  }
 }
 const point=/\b(ponto(?: da| de| do)? (?:carne|hamburguer|hamburger|burger|bife)|grau de cozimento|cozimento da carne)\b/.test(normalizeText(title));
 if(point&&min===1&&max===1){
  const choices=opts.map(show);
  return "Qual é o ponto da carne?\n"+choices.map((value,index)=>(index+1)+". "+value).join("\n")+friendly;
 }
 const text=opts.map((o,index)=>(index+1)+". "+show(o)).join("\n");
 const closing=milk?"Com leite ou sem leite?":flavor?"Qual sabor você prefere?":
  min===0?"Quer algum adicional? Se não, responda *sem extras*.": "Qual opção você prefere?";
 // One item/group per question. Enumerate only active, non-paused menu options.
 return "*"+heading+"*\n\n"+text+"\n\n"+closing+(profile.use_emojis===false?"":" 😊");
}

function quote(draft,ctx){
 const calculated=priceCart(draft.cart,ctx.products,ctx.groups);
 let fee=null;
 if(draft.channel==="pickup")fee=0;
 if(draft.channel==="delivery"){
  if(ctx.store.delivery_fee_mode==="zone"){
   const found=ctx.zones.find(z=>String(z.id)===draft.zone_id&&z.active!==false);
   if(found&&validMoney(found.fee))fee=Number(found.fee);
  } else if(ctx.store.delivery_fee_default!==null&&ctx.store.delivery_fee_default!==undefined&&ctx.store.delivery_fee_default!==""&&validMoney(ctx.store.delivery_fee_default)){
   fee=Number(ctx.store.delivery_fee_default);
  }
 }
 return {...calculated,fee,total:fee===null?null:Math.round((calculated.subtotal+fee)*100)/100};
}
export function quoteDraft(draft,ctx){return quote(draft,ctx);}
function cartText(draft,ctx){
 const q=quote(draft,ctx);
 return q.items.map(item=>compactItemLine(item,{bullet:true,separator:" — "})).join("\n\n")+
  "\n\n*Subtotal:* "+money(q.subtotal);
}
function findZone(text,zones){
 return matchRegisteredDeliveryZone(text,zones);
}
function paymentMethods(store){
 const entries=Array.isArray(store.payment_methods)?store.payment_methods:[];
 const found=new Set();
 for(const raw of entries){
  const t=normalizeText(raw);
  if(t==="pix")found.add("PIX");
  else if(t==="dinheiro")found.add("Dinheiro");
  else if(t==="cartao de credito")found.add("Cartão de crédito");
  else if(t==="cartao de debito")found.add("Cartão de débito");
  else if(t==="cartao")found.add("Cartão"); // old merchant profiles
 }
 return [...found];
}
export function paymentOptions(store){return paymentMethods(store);}
function pickPayment(text,methods){
 const t=normalizeText(text);
 let choice="";
 if(t==="pix"||t==="1")choice="PIX";
 else if(t==="dinheiro"||t==="especie"||t==="cash"||t==="2")choice="Dinheiro";
 else if(t==="cartao de credito"||t==="credito")choice=methods.includes("Cartão de crédito")?"Cartão de crédito":"Cartão";
 else if(t==="cartao de debito"||t==="debito")choice=methods.includes("Cartão de débito")?"Cartão de débito":"Cartão";
 else if(t==="cartao"||t==="3"){
   const available=methods.filter(x=>x.startsWith("Cartão"));
   if(available.length===1)choice=available[0];
 }
 return methods.includes(choice)?choice:"";
}
export function productOrFeeQuestion(input,ctx){
 const txt=normalizeText(input);
 if(!txt||txt.length>320)return "";
 const askingPrice=/\b(quanto custa|qual o preco|preco do|preco da|valor do|valor da|qual valor|preco de|valor de)\b/.test(txt);
 const askingAvailability=/^(tem|voces tem|voce tem|ainda tem|tem hoje|vende|voces vendem)\b/.test(txt);
 const askingFee=/\b(taxa|frete|entrega pro|entrega para|quanto e a entrega|quanto custa a entrega)\b/.test(txt);
 const askingPay=/\b(formas? de pagamento|aceita pix|aceita dinheiro|aceita cartao|pagar no pix|pagar no cartao)\b/.test(txt);
 const askingHours=/\b(horarios?|abre|fecha|funcionamento)\b/.test(txt);
 if(askingAvailability){
  const mentioned=findRequestedProducts(input,ctx.products);
  const found=mentioned.length?ctx.products.find(p=>String(p.id)===mentioned[0].product_id):findProduct(input,ctx.products);
  if(found)return (ctx.profile?.tone==="casual"?"Temos sim! ":"Temos no cardápio: ")+
   "*"+found.name+"* por "+money(found.price)+". Se quiser, me diga a quantidade que eu anoto pra você.";
  return "Qual produto você quer consultar? Posso conferir no cardápio pra você.";
 }
 if(askingPrice){
  const product=findProduct(input,ctx.products);
  if(!product)return "Me diga o nome do produto que deseja consultar; vou conferir no cardápio.";
  return product.name+" custa "+money(product.price)+". Quer que eu adicione ao pedido?";
 }
 if(askingFee){
  if(ctx.store.delivery_fee_mode==="zone"){
   const matches=ctx.zones.filter(z=>txt.includes(normalizeText(z.name)));
   if(matches.length===1&&Number.isFinite(Number(matches[0].fee)))
    return "A entrega para "+matches[0].name+" custa "+money(matches[0].fee)+".";
   return "A taxa varia conforme o bairro. Bairros cadastrados:\n"+
    ctx.zones.slice(0,15).map(z=>z.name+" — "+money(z.fee)).join("\n");
  }
  const fee=ctx.store.delivery_fee_default;
  if(fee===null||fee===undefined||fee===""||!validMoney(fee))
   return "A taxa de entrega ainda precisa ser confirmada pela loja. Não vou informar um valor sem cadastro.";
  return "A taxa de entrega cadastrada é "+money(fee)+".";
 }
 if(askingPay){
  const configured=paymentMethods(ctx.store);
  if(!configured.length)return "As formas de pagamento ainda não foram cadastradas no sistema. A loja precisa confirmar.";
  return "Formas de pagamento cadastradas: "+configured.join(", ")+".";
 }
 if(askingHours){
  const hours=Array.isArray(ctx.store.opening_hours)?ctx.store.opening_hours:[];
  const days=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
  const configured=hours.filter(d=>d.enabled&&Array.isArray(d.periods)&&d.periods.length);
  if(!configured.length)return "O horário de funcionamento ainda não está preenchido no sistema. Consulte a equipe da loja.";
  return "Horários cadastrados:\n"+configured.sort((a,b)=>a.weekday-b.weekday).map(d=>days[d.weekday]+": "+d.periods.map(p=>p.start+"–"+p.end).join(" e ")).join("\n")+
    (ctx.store.enforce_opening_hours===true?(effectiveChannels(ctx.store).outsideHours?"\nNo momento estamos fora do horário de pedidos.":"\nNo momento estamos dentro do expediente."):"\nOs horários ainda não restringem automaticamente os pedidos online.");
 }
 return "";
}
function parseAddress(text){
 const address=extractVerifiedStreet(text);
 if(!address)return null;
 // Never store unclassified speech, a name or a payment as a street/reference.
 return {street:address.street,number:address.number,reference:address.reference||""};
}
export function presentReview(draft,ctx){
 const q=quote(draft,ctx);
 const details=orderItemLines(q.items).join("\n\n");
 const address=draft.channel==="delivery"?
  orderDeliveryAddress({
   address_street:draft.street,
   address_number:draft.number,
   address_district:draft.district,
   address_reference:draft.reference
  }):"Retirada: na loja";
 return [
  "🧾 *Confira seu pedido*","",
  details,"",
  "Itens: "+money(q.subtotal)+(draft.channel==="delivery"?
   " | Entrega: "+(q.fee===null?"a confirmar":money(q.fee)):""),
  "*Total: "+(q.total===null?"a confirmar":money(q.total))+"*","",
  address,"Nome: "+draft.name,"Pagamento: "+(draft.payment||"a confirmar"),
  ...(draft.payment==="Dinheiro"&&draft.change_for?
   ["Troco para "+money(draft.change_for)+(q.total===null?"":" (troco: "+money(draft.change_for-q.total)+")")]:[]),
  "",q.total===null?"Preciso confirmar a taxa de entrega antes de registrar.":
   "Tudo certinho? Responda *CONFIRMAR* para concluir. 😊"
 ].filter(line=>line!==undefined&&line!==null).join("\n").trim();
}

export function nextCommerceTurn(previous={},incoming="",rawContext={},mode="test"){
 const ctx={products:publicCatalog(rawContext.products||[],rawContext.categories||[]),learning:rawContext.juiceLearning||{},
  salesPopularity:rawContext.salesPopularity||{},avoidUpsell:rawContext.conversationMemory?.preferences?.avoidUpsell===true,
  groups:rawContext.groups||[],categories:rawContext.categories||[],zones:(rawContext.zones||[]).filter(z=>z.active!==false).sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)),
  store:rawContext.store||{},profile:rawContext.profile||{}};
 const d={...freshDraft(),...(previous.draft||{})};
 // Keep the previous validated conversation snapshot immutable. A retry or
 // out-of-order WhatsApp message must not inherit mutations from another turn.
 const cloneSelections=rows=>(Array.isArray(rows)?rows:[]).map(row=>({
  ...row,option_ids:Array.isArray(row.option_ids)?[...row.option_ids]:[]
 }));
 d.cart=(Array.isArray(d.cart)?d.cart:[]).map(item=>({...item,selections:cloneSelections(item.selections)}));
 d.pending=d.pending?{...d.pending,selections:cloneSelections(d.pending.selections)}:null;
 d.queued_products=(Array.isArray(d.queued_products)?d.queued_products:[]).map(x=>({...x}));
 d.upsell_queue=Array.isArray(d.upsell_queue)?[...d.upsell_queue]:[];
 let stage=previous.stage||"start";
 const original=clean(incoming,1200);
 const msg=normalizeText(original);
 const commit=(reply,newStage=stage,meta={})=>{if(newStage==="review"&&!d.request_id)d.request_id=crypto.randomUUID();return {reply:warmReply(reply,newStage,ctx.profile),stage:newStage,draft:d,shouldCreate:false,...meta};};
 const askChannel=()=>"Agora, é para *entrega* ou *retirada*? 😊";
 const finishUpsellQueue=()=>{
  while(d.upsell_queue.length){
   const id=d.upsell_queue.shift();
   const selected=ctx.products.find(p=>String(p.id)===String(id));
   if(!selected)continue; // It may have become unavailable.
   d.pending={product_id:String(selected.id),quantity:1,selections:[]};
   d.complement_index=0;
   const groups=itemChoiceGroups(ctx.groups,selected.id);
   if(groups.length)return commit(presentGroup(groups[0],ctx.profile,"",selected.name),"complement");
   d.cart.push(d.pending);d.pending=null;
  }
  d.upsell_return_to_checkout=false;
  return commit(askChannel(),"channel");
 };
 const selectItem=(selected,quantity,fromQueue=false,detail="")=>{
  const associated=itemChoiceGroups(ctx.groups,selected.id);
  d.pending={product_id:String(selected.id),quantity,selections:inferProductSelections(associated,detail)};
  const initialDefault=defaultJuicePreparation({store:ctx.store,product:selected,groups:associated,selections:d.pending.selections,learning:ctx.learning});
  if(initialDefault)d.pending.selections.push(initialDefault);
  d.pending_hint=String(detail||"").slice(0,130);
  d.complement_index=0;
  if(associated.length){
   // The customer's first message may already contain the exact flavor.
   // Never re-ask a chosen option. Any missing mandatory option remains a question.
   const selectedGroups=new Set(d.pending.selections.map(x=>x.group_id));
   if(associated.every(g=>selectedGroups.has(String(g.id))))return finishPending();
   d.complement_index=associated.findIndex(g=>!selectedGroups.has(String(g.id)));
   return commit(presentGroup(associated[d.complement_index],ctx.profile,detail,selected.name),"complement");
  }
  return finishPending();
 };
 const startNextQueued=()=>{
  while((d.queued_products||[]).length){
   const next=d.queued_products.shift();
   const selected=ctx.products.find(p=>String(p.id)===String(next?.product_id));
   if(selected)return selectItem(selected,Number(next.quantity)||1,true,next.detail||"");
  }
  return commit("Anotei! 😊\n\n"+cartText(d,ctx)+"\n\nQuer acrescentar algo ou já podemos seguir?","cart");
 };
 const finishPending=()=>{
  const item=d.pending;
  if(!item)return commit("Vamos escolher o item novamente.","product");
  d.cart.push(item);d.pending=null;d.pending_hint="";d.complement_index=0;
  try{quote(d,ctx);}catch(e){
   d.cart.pop();
   return commit("Não consegui validar as opções desse item. Escolha novamente no cardápio.","product");
  }
  if(d.upsell_return_to_checkout)return finishUpsellQueue();
  if((d.queued_products||[]).length)return startNextQueued();
  return commit("Anotei! 😊\n\n"+cartText(d,ctx)+"\n\nQuer acrescentar algo ou já podemos seguir?","cart");
 };
 if(!msg)return commit("Pode enviar sua mensagem em texto, por favor?");
 if(/^(parar|pare|sair|nao me chame|nao envie mensagem|nao quero receber mensagens|sem lembretes)$/.test(msg)){
  d.followup_opt_out=true;d.menu_link_shared=false;
  return commit("Tudo bem! Não enviarei lembretes por aqui. Se precisar de ajuda com o cardápio, é só me chamar.","product");
 }
 if(/^(cancelar|cancelar pedido|reiniciar|comecar de novo|recomecar|menu inicial)$/.test(msg)){
  return {reply:"Tudo bem, vamos recomeçar. 😊\n\n"+presentProducts(ctx.products,ctx.profile,ctx.store),stage:"product",draft:{...freshDraft(),menu_link_shared:Boolean(storeMenuUrl(ctx.store)),followup_opt_out:Boolean(d.followup_opt_out)},shouldCreate:false};
 }
 if(stage==="done"||stage==="start"){
  if(!ctx.products.length)return commit(presentProducts(ctx.products,ctx.profile,ctx.store),"product");
  stage="product";
  if(greetingIntent(msg)||catalogIntent(msg,ctx.store.business_vertical)||["iniciar","teste"].includes(msg)){
   d.menu_link_shared=Boolean(storeMenuUrl(ctx.store));
   return commit(presentProducts(ctx.products,ctx.profile,ctx.store),"product");
  }
 }
 if(stage==="product"){
  const information=productOrFeeQuestion(original,ctx);
  if(information)return commit(information,"product");
  if(greetingIntent(msg)||catalogIntent(msg,ctx.store.business_vertical)||msg==="ver produtos"){
   d.menu_link_shared=Boolean(storeMenuUrl(ctx.store));
   return commit(presentProducts(ctx.products,ctx.profile,ctx.store),"product");
  }
  const mentioned=findDetailedRequestedProducts(original,ctx.products,ctx.groups);
  const selected=mentioned.length?ctx.products.find(p=>String(p.id)===mentioned[0].product_id):
   findProduct(original,ctx.products);
  if(!selected)return commit("Não encontrei essa opção no catálogo atual. Posso te ajudar a escolher? 😊\n\n"+presentProducts(ctx.products,ctx.profile,ctx.store),"product");
  if(ctx.store.business_vertical==="services"){
   const slug=clean(ctx.store.public_slug||ctx.store.slug,100);
   const available=ctx.store.service_booking_enabled===true&&ctx.store.is_open!==false;
   return commit(selected.name+" — "+money(selected.price)+".\n"+
     (available?"Para solicitar um horário, escolha a data pelo catálogo: https://next-delivery.base44.app/"+slug:
      "A empresa ainda não habilitou solicitações de agendamento.")+
     "\nO horário precisa ser confirmado pela equipe.","product");
  }
  if(mentioned.length>1)d.queued_products=mentioned.slice(1);
  return selectItem(selected,mentioned.length?mentioned[0].quantity:parseQuantity(original),false,mentioned[0]?.detail||"");
 }
 if(stage==="complement"){
  const associated=itemChoiceGroups(ctx.groups,d.pending?.product_id);
  const g=associated[d.complement_index];
  if(!d.pending||!g)return commit("Vamos escolher o produto novamente.\n"+presentProducts(ctx.products,ctx.profile,ctx.store),"product");
  // A customer may voluntarily answer flavor and milk together; retain those
  // explicit choices, but never demand both in the same question.
  const option=prefillSingleOption(g,original);
  const parsed=option?{ids:option.option_ids}:parseOptionSelection(original,g);
  if(parsed.error)return commit(colaQuestion(g,original)||
   "Não consegui identificar essa opção.\n\n"+presentGroup(g,ctx.profile,d.pending_hint,
    ctx.products.find(p=>String(p.id)===String(d.pending?.product_id))?.name),"complement");
  d.pending.selections.push({group_id:String(g.id),option_ids:parsed.ids});
  if(flavorMilkPair(associated)){
   for(const extra of associated.filter(item=>String(item.id)!==String(g.id))){
    const selected=prefillSingleOption(extra,original);
    if(selected&&!d.pending.selections.some(x=>String(x.group_id)===String(extra.id)))
     d.pending.selections.push(selected);
   }
  }
  const product=ctx.products.find(p=>String(p.id)===String(d.pending?.product_id));
  const milkDefault=defaultJuicePreparation({store:ctx.store,product,groups:associated,
   selections:d.pending.selections,learning:ctx.learning});
  if(milkDefault)d.pending.selections.push(milkDefault);
  d.complement_index+=1;
  const next=associated.findIndex((item,index)=>index>=d.complement_index&&!d.pending.selections.some(x=>String(x.group_id)===String(item.id)));
  if(next>=0){d.complement_index=next;return commit(presentGroup(associated[next],ctx.profile,"",
    ctx.products.find(p=>String(p.id)===String(d.pending?.product_id))?.name),"complement");}
  return finishPending();
 }
 if(stage==="complement_pair"){
  // Resume sessions saved before the sequential flavor/milk rollout.
  const associated=itemChoiceGroups(ctx.groups,d.pending?.product_id);
  if(!d.pending||!associated.length)return commit("Vamos escolher o item novamente.","product");
  const unanswered=associated.findIndex(g=>!d.pending.selections.some(s=>String(s.group_id)===String(g.id)));
  if(unanswered<0)return finishPending();
  d.complement_index=unanswered;
  return nextCommerceTurn({stage:"complement",draft:d},original,rawContext,mode);
 }
 if(stage==="cart"){
  const information=productOrFeeQuestion(original,ctx);
  if(information)return commit(information,"cart");
  if(finishCartIntent(msg)||declineExtraItems(msg)){
   if(!d.cart.length)return commit(presentProducts(ctx.products,ctx.profile,ctx.store),"product");
   if(declineExtraItems(msg))return commit(askChannel(),"channel");
   if(!d.upsell_shown&&!ctx.avoidUpsell){
    const offer=crossSellSuggestions(d,ctx);
    d.upsell_shown=true;
    if(offer.beverage||offer.dessert||offer.other){
     d.upsell_offer={beverage_id:offer.beverage?.id||"",beverage_alt_id:offer.beverageAlt?.id||"",dessert_id:offer.dessert?.id||"",other_id:offer.other?.id||""};
     return commit(crossSellPrompt(offer,ctx.profile),"upsell");
    }
   }
   return commit(askChannel(),"channel");
  }
  const mentioned=findDetailedRequestedProducts(original,ctx.products,ctx.groups);
  if(mentioned.length){
   if(mentioned.length>1)d.queued_products=mentioned.slice(1);
   const selected=ctx.products.find(p=>String(p.id)===mentioned[0].product_id);
   if(selected)return selectItem(selected,mentioned[0].quantity,false,mentioned[0].detail||"");
  }
  if(/\b(adicionar|mais|outro|comprar)\b/.test(msg)){
   return commit("Claro! 😊 Pode me dizer o nome do que gostaria de acrescentar, ou consultar nosso cardápio:\n"+(storeMenuUrl(ctx.store)||"Peça o catálogo por aqui."),"product");
  }
  // Support "mais 1 X" in same message without losing cart.
  const found=findProduct(original,ctx.products);
  if(found)return nextCommerceTurn({stage:"product",draft:d},original,ctx,mode);
  return commit("Entendi! Só para confirmar: quer incluir mais algum item ou já podemos seguir para entrega ou retirada? 😊","cart");
 }
 if(stage==="upsell"){
  const saved=d.upsell_offer||{};
  const lookup=id=>id?ctx.products.find(p=>String(p.id)===String(id))||null:null;
  const main=lookup(saved.beverage_id),alternative=lookup(saved.beverage_alt_id);
  const offer={
   beverage:main||alternative,
   beverageAlt:main?alternative:null,
   dessert:lookup(saved.dessert_id),
   other:lookup(saved.other_id)
  };
  const wasRemoved=["beverage_id","beverage_alt_id","dessert_id","other_id"].some(key=>
   saved[key]&&!lookup(saved[key]));
  if(wasRemoved){
   // The menu changed after the earlier suggestion. Never quietly replace
   // a confirmed choice, and never repeat a paused item in the new message.
   d.upsell_offer={beverage_id:offer.beverage?.id||"",
    beverage_alt_id:offer.beverageAlt?.id||"",dessert_id:offer.dessert?.id||"",
    other_id:offer.other?.id||""};
   if(!offer.beverage&&!offer.dessert&&!offer.other){
    d.upsell_queue=[];return finishUpsellQueue();
   }
   return commit("Uma das opções que te ofereci ficou indisponível. 😊\n"+
    crossSellPrompt(offer,ctx.profile),"upsell");
  }
  const selected=declineExtraItems(msg)?[]:selectCrossSell(original,offer);
  if(selected===null)return commit(crossSellPrompt(offer,ctx.profile)||
   "Esse adicional não está disponível no momento. Vamos seguir com seu pedido?","upsell");
  d.upsell_queue=selected.map(p=>String(p.id));
  d.upsell_return_to_checkout=true;
  return finishUpsellQueue();
 }
 if(stage==="channel"){
  const availability=effectiveChannels(ctx.store);
  if(/\b(entrega|delivery|entregar|receber em casa)\b/.test(msg)||msg==="1"){
   if(!availability.delivery)return commit("O delivery está fechado neste momento. Posso ajudar com a retirada, se estiver disponível.","channel");
   d.channel="delivery";
   if(ctx.store.delivery_fee_mode==="zone"){
    if(!ctx.zones.length)return commit("Ainda não há bairros habilitados para entrega. Não posso garantir um valor ou aceitar o pedido por aqui.","channel");
    return commit("Em qual *bairro* você gostaria de receber? 🛵 Vou conferir a taxa antes de finalizar.","zone");
   }
   return commit("Qual é seu bairro para entrega?","district");
  }
  if(/\b(retirada|retirar|buscar|balcao)\b/.test(msg)||msg==="2"){
   if(!availability.pickup)return commit("A retirada está fechada neste momento. Confira as outras opções.","channel");
   d.channel="pickup";return commit("🏪 Retirada combinada! 😊 Qual *nome* coloco no pedido e como prefere pagar?","name");
  }
  return commit("Você prefere *entrega* 🛵 ou *retirada* na loja?","channel");
 }
 if(stage==="zone"){
  const selected=findZone(original,ctx.zones);
  if(!selected)return commit("Ainda não localizei esse bairro entre os atendidos. Confira algumas opções:\n"+ctx.zones.slice(0,10).map(z=>"• "+z.name+" — "+money(z.fee)).join("\n")+"\n\nQual deles é o seu?","zone");
  d.zone_id=String(selected.id);d.district=clean(selected.name,150);
  return commit("A taxa fica em *"+money(selected.fee)+"*.\n\nMe diga sua *rua e número*. Se quiser agilizar, pode mandar *nome; rua, número; pagamento* tudo junto. 😊","address");
 }
 if(stage==="district"){
  if(original.length<2)return commit("Me diga o bairro para entregar, por favor.","district");
  d.district=clean(original,150);
  const configured=ctx.store.delivery_fee_default!==null&&ctx.store.delivery_fee_default!==undefined&&ctx.store.delivery_fee_default!==""&&validMoney(ctx.store.delivery_fee_default);
  return commit((configured?"Taxa de entrega cadastrada: "+money(ctx.store.delivery_fee_default)+".\n":"A taxa deste delivery ainda precisa ser confirmada pela loja.\n")+
   "Envie *nome; rua, número; pagamento* (ex.: *Ana; Rua Exemplo, 123; PIX*), ou apenas rua e número.","address");
 }
 if(stage==="address"){
  // Optional fast-path: capture all shipping details in one WhatsApp reply.
  // The old two-step address/name flow remains supported.
  const parts=original.split(";").map(x=>x.trim());
  if(parts.length>=2){
   const address=parseAddress(parts[1]);
   if(isPlausibleName(parts[0])&&address){
    d.name=nameFromText(parts[0]);
    d.street=address.street;d.number=address.number;d.reference=address.reference;
    if(parts.length>=3)return nextCommerceTurn({stage:"name",draft:d},
      d.name+";"+parts[2]+(parts[3]?";"+parts[3]:""),rawContext,mode);
    return commit("Endereço anotado. Falta apenas o pagamento. PIX, dinheiro ou cartão?","payment");
   }
  }
  const address=parseAddress(original);
  if(!address)return commit("Informe rua e número: *Rua Exemplo, 123*. Se preferir, já envie *nome; rua, número; pagamento*.","address");
  d.street=address.street;d.number=address.number;d.reference=address.reference;
  return commit("Qual seu *nome* pra colocar na comanda? Pode mandar *nome; pagamento* juntos. 😊","name");
 }
 if(stage==="name"){
  const parts=original.split(";").map(x=>x.trim());
  if(parts.length>=2&&isPlausibleName(parts[0])){
   d.name=nameFromText(parts[0]);
   const paymentTurn=nextCommerceTurn({stage:"payment",draft:d},parts[1],rawContext,mode);
   if(paymentTurn.stage==="change"&&parts[2])return nextCommerceTurn({stage:"change",draft:paymentTurn.draft},parts[2],rawContext,mode);
   return paymentTurn;
  }
  const verifiedName=nameFromText(original);
  if(!verifiedName)return commit("Qual seu *nome* pra colocar na comanda? 😊","name");
  d.name=verifiedName;
  const realOptions=paymentMethods(ctx.store);
  const options=mode==="live"?realOptions:(realOptions.length?realOptions:["PIX","Dinheiro","Cartão"]);
  if(!options.length)return commit("As formas de pagamento da loja ainda não foram configuradas. Vou precisar que a equipe confirme antes de fechar o pedido.","payment");
  return commit("Obrigada, *"+d.name+"*! 😊 Qual forma de pagamento você prefere?\n"+
    options.join(" · ")+(realOptions.length?"":"\n*Somente no teste*: a loja ainda precisa configurar os métodos aceitos."),"payment");
 }
 if(stage==="payment"){
  const actual=paymentMethods(ctx.store);
  const available=mode==="live"?actual:(actual.length?actual:["PIX","Dinheiro","Cartão"]);
  if(!available.length)return commit("As formas de pagamento precisam ser cadastradas pelo responsável da loja antes da finalização.","payment");
  const method=pickPayment(msg,available);
  if(!method)return commit("Esta forma de pagamento não consta nas configurações da loja. Opções: "+available.join(", ")+".","payment");
  if(method!=="Dinheiro"||d.payment!==method){
   d.change_for=0;d.cash_change_answered=false;
  }
  d.payment=method;
  if(method==="Dinheiro")return commit("Vai precisar de troco? 💵 Se sim, para qual valor? Pode responder *50 reais* ou *sem troco*.","change");
  return commit(presentReview(d,ctx),"review");
 }
 if(stage==="change"){
  const q=quote(d,ctx);
  if(isNo(msg)||/^(nao preciso|sem troco|valor exato|nao precisa)$/.test(msg)){
   d.change_for=0;d.cash_change_answered=true;return commit(presentReview(d,ctx),"review");
  }
  const amount=cashTenderAmount(original);
  if(!Number.isFinite(amount)||amount<=0)return commit("Qual o valor em dinheiro para o troco? Ex.: *50* ou *100*.","change");
  if(q.total===null)return commit("A taxa de entrega não está configurada; não consigo calcular o troco até confirmar o total.","change");
  if(amount<q.total)return commit("O pedido totaliza "+money(q.total)+". O valor informado para troco precisa ser igual ou maior.","change");
  d.change_for=Math.round(amount*100)/100;d.cash_change_answered=true;
  return commit(presentReview(d,ctx),"review");
 }
 if(stage==="review"){
  if(!isYes(msg))return commit("Para confirmar, responda *CONFIRMAR*; para recomeçar, *CANCELAR*.","review");
  const availability=effectiveChannels(ctx.store);
  if(!availability[d.channel])return commit("O atendimento deste canal foi encerrado. Seu pedido não foi enviado.","review");
  let priced;
  try{priced=quote(d,ctx);}catch(e){return commit("O preço ou a disponibilidade mudou: "+String(e.message||"erro")+". Recomece para conferir.","review");}
  if(priced.total===null&&mode==="live")return commit("A taxa de entrega ainda está sem configuração. Preciso que a loja confirme antes de registrar um pedido.","review");
  const available=paymentMethods(ctx.store);
  if(mode==="live"&&!available.includes(d.payment))return commit("A forma de pagamento foi alterada; escolha outra antes de prosseguir.","payment");
  if(d.payment!=="Dinheiro"){d.change_for=0;d.cash_change_answered=false;}
  if(d.payment==="Dinheiro"&&d.change_for>0&&d.change_for<priced.total)return commit("O valor para troco não cobre o total atualizado.","change");
  if(mode!=="live")return {stage:"done",draft:freshDraft(),shouldCreate:false,reply:"✅ *Comanda simulada!*\n"+cartText(d,ctx)+"\nEntrega: "+(priced.fee===null?"a confirmar":money(priced.fee))+"\n*Total: "+(priced.total===null?"a confirmar":money(priced.total))+"*\n"+(d.channel==="delivery"?"Destino: "+d.street+", "+d.number+" — "+d.district:"Retirada no balcão")+"\nPagamento: "+d.payment+"\n*Teste simulado concluído, sem venda ou cobrança real.*"};
  if(!d.request_id)d.request_id=crypto.randomUUID();
  return {stage:"submitting",draft:d,shouldCreate:true,reply:"Registrando seu pedido... Confirmação pendente.",request:{
   slug:ctx.store.public_slug||ctx.store.slug,customer_name:d.name,customer_phone:clean(rawContext.phone,15),
   fulfillment_type:d.channel,items:d.cart,payment_method:d.payment,cash_change_for:d.payment==="Dinheiro"?(d.change_for||undefined):undefined,
   expected_total:priced.total,
   delivery_zone_id:d.zone_id,address_district:d.district,address_street:d.street,address_number:d.number,
   address_reference:d.reference,address_city:ctx.store.address_city||"",client_request_id:d.request_id
  }};
 }
 if(stage==="submitting")return commit("Seu pedido está sendo registrado. Confira a confirmação antes de reenviar.","submitting");
 return commit("Posso te ajudar com nosso cardápio. Envie *menu* para começar.","product");
}

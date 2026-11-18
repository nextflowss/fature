// Store-scoped learning from orders already confirmed by checkout.
// Never edits products, prices or menu availability and never defaults to a paid option.
const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
const isFlavor=g=>/\bsabor(?:es)?\b/.test(normalize(g?.name));
const isMilk=g=>/\bleite\b/.test(normalize(g?.name));
export const isJuiceProduct=product=>/\bsucos?\b/.test(normalize(product?.name));
const key=(productId,flavorId)=>String(productId)+"|"+String(flavorId);
const countableStatus=new Set(["received","preparing","ready","out_for_delivery","completed"]);
export function summarizeJuiceChoices(orders=[],groups=[],products=[]){
 const counts=new Map();
 const productsById=new Map(products.map(p=>[String(p.id),p]));
 for(const order of (Array.isArray(orders)?orders:[]).slice(0,160)){
  if(!countableStatus.has(order?.status))continue;
  for(const item of (Array.isArray(order?.items)?order.items:[])){
   const product=productsById.get(String(item.product_id));
   if(!isJuiceProduct(product))continue;
   const selected=Array.isArray(item.selected_complements)?item.selected_complements:[];
   const flavor=selected.find(s=>isFlavor(s)||isFlavor(groups.find(g=>String(g.id)===String(s.group_id))));
   const milk=selected.find(s=>isMilk(s)||isMilk(groups.find(g=>String(g.id)===String(s.group_id))));
   if(!flavor?.options?.length||!milk?.options?.length)continue;
   const prep=normalize(milk.options[0].name);
   if(prep!=="sem leite"&&prep!=="com leite")continue;
   const flavorId=String(flavor.options[0].id||"");
   if(!flavorId)continue;
   const id=key(item.product_id,flavorId);
   const before=counts.get(id)||{withMilk:0,withoutMilk:0};
   before[prep==="sem leite"?"withoutMilk":"withMilk"]+=
    Number.isSafeInteger(Number(item.quantity))&&Number(item.quantity)>0?Number(item.quantity):1;
   counts.set(id,before);
  }
 }
 return Object.fromEntries(counts);
}
function explicitDgustarDefault(store,flavor){
 // This rule is for the actual Dgustar catalog; other tenants keep asking.
 const name=normalize(store?.display_name);
 const slug=normalize(store?.public_slug||store?.slug);
 if(!/dgustar/.test(name)&&slug!=="dgustar")return false;
 return ["acerola","caja"].includes(normalize(flavor?.name));
}
export function defaultJuicePreparation({store={},product,groups=[],selections=[],learning={}}){
 if(!isJuiceProduct(product))return null;
 const flavorGroup=groups.find(isFlavor),milkGroup=groups.find(isMilk);
 if(!flavorGroup||!milkGroup)return null;
 if(selections.some(s=>String(s.group_id)===String(milkGroup.id)))return null;
 const choice=selections.find(s=>String(s.group_id)===String(flavorGroup.id));
 if(!choice||choice.option_ids?.length!==1)return null;
 const flavor=(flavorGroup.options||[]).find(o=>String(o.id)===String(choice.option_ids[0]));
 const noMilk=(milkGroup.options||[]).find(o=>normalize(o.name)==="sem leite"&&o.active!==false&&
  (!o.paused_until||Date.parse(o.paused_until)<=Date.now()));
 if(!flavor||!noMilk)return null;
 const stats=learning[key(product.id,flavor.id)]||{};
 const yes=Number(stats.withMilk||0),no=Number(stats.withoutMilk||0);
 // An evidence-based shortcut requires several independent confirmed choices,
 // very high agreement, and no additional charge; a customer's explicit answer wins.
 const learned=no>=10 && no/(no+yes)>=0.9;
 if(!explicitDgustarDefault(store,flavor)&&!learned)return null;
 return {group_id:String(milkGroup.id),option_ids:[String(noMilk.id)]};
}

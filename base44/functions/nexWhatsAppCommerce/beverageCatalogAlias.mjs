// Catalog-grounded beverage synonyms. A colloquial "coca lata" is a REFREGRIGERANTE
// product + a pending selection, never an invented standalone catalog item.
// Alias expansion is allowed only when one sellable "Refri Lata" product is
// actually linked to an enabled complement group containing Coca/Zero options.
export const sodaNormalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
const isActive=row=>row?.active!==false&&(!row?.paused_until||Date.parse(row.paused_until)<=Date.now());
const isSodaGroup=g=>/refri.*lata|refrigerante.*lata/i.test(sodaNormalize(g?.name));
const isCanProduct=p=>/\b(refri|refrigerante)\b.*\blata\b|\blata\b.*\b(refri|refrigerante)\b/.test(sodaNormalize(p?.name));
const cokeOption=o=>/\bcoca\b/.test(sodaNormalize(o?.name));
const zeroOption=o=>/\bzero\b/.test(sodaNormalize(o?.name));
export function verifiedCanProduct(products=[],groups=[]){
 const candidates=new Map();
 for(const group of groups){
  if(!isActive(group)||!isSodaGroup(group))continue;
  const options=(group.options||[]).filter(isActive);
  if(!options.some(cokeOption))continue;
  for(const id of group.product_ids||[]){
   const product=products.find(p=>String(p.id)===String(id)&&isCanProduct(p)&&p.available!==false&&isActive(p));
   if(product)candidates.set(String(product.id),product);
  }
 }
 return candidates.size===1?[...candidates.values()][0]:null;
}
// Calls return indexes in the same normalized customer utterance used by
// the canonical parser. Never invent product IDs or prices.
export function canDrinkMentions(input,products=[],groups=[]){
 const product=verifiedCanProduct(products,groups);
 if(!product)return [];
 const text=sodaNormalize(input);
 const regex=/\b(?:coca(?: cola)?(?: zero)?|guarana(?: jesus)?)(?:\s+(?:lata|350(?:\s*ml)?))?\b/g;
 const found=[];
 for(const match of text.matchAll(regex)){
  // An isolated "cola" is too ambiguous; Coke or Guarana must be explicit.
  found.push({index:match.index,length:match[0].length,product_id:String(product.id),detail:match[0]});
 }
 return found.slice(0,8);
}
export function colaVariant(group,input){
 if(!isSodaGroup(group))return null;
 const text=sodaNormalize(input);
 if(!/\bcoca\b/.test(text)&&!/\bnormal\b|\boriginal\b|\btradicional\b|\bzero\b/.test(text))return null;
 const options=(group.options||[]).filter(isActive).filter(cokeOption);
 const regular=options.filter(o=>!zeroOption(o));
 const zero=options.filter(zeroOption);
 if(regular.length!==1||zero.length!==1)return null;
 if(/\bzero\b|\bsem acucar\b/.test(text))return {id:String(zero[0].id),ambiguous:false};
 if(/\bnormal\b|\boriginal\b|\btradicional\b/.test(text))return {id:String(regular[0].id),ambiguous:false};
 if(/\bcoca\b/.test(text))return {id:"",ambiguous:true};
 return null;
}
export function colaQuestion(group,detail){
 const selection=colaVariant(group,detail);
 if(!selection?.ambiguous)return "";
 return "Você prefere *Coca-Cola normal* ou *Coca-Cola Zero*? 🥤";
}

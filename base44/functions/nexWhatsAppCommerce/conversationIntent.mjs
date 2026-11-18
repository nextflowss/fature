import {canDrinkMentions} from "./beverageCatalogAlias.mjs";
// Deterministic multi-item extraction. It only returns catalog-backed product IDs.
// The customer text cannot add prices, alter options or bypass the checkout.
const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
const singular=word=>word.length>4&&word.endsWith("s")?word.slice(0,-1):word;
const words=value=>normalize(value).split(" ").filter(Boolean).map(singular);
const phrase=value=>words(value).join(" ");
const isIgnored=word=>["com","sem","para","por","uma","uns","umas","de","do","da","dos","das"].includes(word);
const quantityWords={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6};
function quantityBefore(message,start,previousEnd){
 const segment=message.slice(Math.max(0,previousEnd),start).trim();
 const match=segment.match(/(?:^|\s)(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis)(?:\s+(?:unidade|unidades))?$/);
 const raw=match?.[1];
 const qty=raw?quantityWords[raw]||Number(raw):1;
 return Number.isInteger(qty)&&qty>=1&&qty<=30?qty:1;
}
const locate=(text,pattern)=>{
 if(!pattern)return -1;
 return (" "+text+" ").indexOf(" "+pattern+" ");
};
export function findRequestedProducts(input,products=[]){
 const text=phrase(input);
 if(!text)return [];
 const candidates=products.map(p=>{
  const tokens=words(p.name);
  return {product:p,full:tokens.join(" "),first:tokens.find(w=>w.length>=4&&!isIgnored(w))||""};
 });
 // A shortened name is accepted only when unique across all available items.
 const aliasCount=new Map();
 for(const c of candidates)if(c.first)aliasCount.set(c.first,(aliasCount.get(c.first)||0)+1);
 const matches=[];
 for(const c of candidates){
  let index=locate(text,c.full),length=c.full.length;
  if(index<0&&c.first&&aliasCount.get(c.first)===1){
   index=locate(text,c.first);length=c.first.length;
  }
  if(index>=0)matches.push({index,length,product:c.product});
 }
 // Longest explicit name wins if product-name matches overlap.
 matches.sort((a,b)=>a.index-b.index||b.length-a.length);
 const nonOverlapping=[];
 for(const match of matches){
  if(nonOverlapping.some(x=>match.index<x.index+x.length&&x.index<match.index+match.length))continue;
  nonOverlapping.push(match);
 }
 return nonOverlapping.slice(0,8).map((match,i)=>({
  product_id:String(match.product.id),
  quantity:quantityBefore(text,match.index,i?nonOverlapping[i-1].index+nonOverlapping[i-1].length:0)
 }));
}

/** Preserve nearby customer modifiers (flavor, size, milk) per item.
 * Existing findRequestedProducts contract stays unchanged for other callers.
 */
export function findDetailedRequestedProducts(input,products=[],groups=[]){
 // Very narrow, catalog-backed typo correction found in real voice/WhatsApp
 // orders ("cozinha com suco" -> "coxinha com suco"). Never invent a product.
 const hasCoxinha=products.some(p=>normalize(p.name)==="coxinha");
 const hasCozinha=products.some(p=>normalize(p.name)==="cozinha");
 const original=String(input||"");
 const corrected=hasCoxinha&&!hasCozinha&&/\b(cozinha)\s+(?:com|e)\s+(?:um\s+|uma\s+)?(?:suco|refri|refrigerante)\b/i.test(original)?
  original.replace(/\bcozinha\b/gi,"coxinha"):original;
 const raw=phrase(corrected);
 if(!raw)return [];
 const base=findRequestedProducts(corrected,products);
 const entries=base.map(item=>{
  const product=products.find(p=>String(p.id)===String(item.product_id));
  const toks=words(product?.name||"");
  const full=toks.join(" ");
  let index=locate(raw,full),length=full.length;
  if(index<0){
   const first=toks.find(w=>w.length>=4&&!isIgnored(w))||"";
   if(first){index=locate(raw,first);length=first.length;}
  }
  return {...item,index,length,alias:false};
 }).filter(x=>x.index>=0);
 const aliases=canDrinkMentions(raw,products,groups).filter(mention=>{
  // "um refri lata sabor coca" = one item with the Coca option.
  const sameName=entries.find(d=>d.product_id===mention.product_id&&d.index<mention.index);
  if(!sameName)return true;
  const between=raw.slice(sameName.index+sameName.length,mention.index);
  return /\be\s+(?:uma?\s+)?$/.test(between);
 }).map(x=>({...x,alias:true}));
 const sorted=[...entries,...aliases].sort((a,b)=>a.index-b.index||b.length-a.length);
 const distinct=[];
 for(const candidate of sorted){
  if(distinct.some(x=>candidate.index<x.index+x.length&&x.index<candidate.index+candidate.length))continue;
  distinct.push(candidate);
 }
 return distinct.slice(0,8).map((entry,i)=>{
  const next=distinct[i+1];
  const until=next&&next.index>=entry.index+entry.length?next.index:raw.length;
  const extra=raw.slice(entry.index+entry.length,until).trim();
  const detail=(entry.alias?entry.detail+" ":"")+extra;
  return {
   product_id:entry.product_id,
   quantity:quantityBefore(raw,entry.index,i?distinct[i-1].index+distinct[i-1].length:0),
   detail:detail.trim().slice(0,130)
  };
 });
}

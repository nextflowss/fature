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
export function findDetailedRequestedProducts(input,products=[]){
 const found=findRequestedProducts(input,products);
 const raw=phrase(input);
 if(!found.length)return [];
 const entries=found.map(item=>{
  const product=products.find(p=>String(p.id)===String(item.product_id));
  const toks=words(product?.name||"");
  const full=toks.join(" ");
  let index=locate(raw,full),matchLength=full.length;
  if(index<0){
   const first=toks.find(w=>w.length>=4&&!isIgnored(w))||"";
   if(first){index=locate(raw,first);matchLength=first.length;}
  }
  return {...item,index,matchLength};
 });
 return entries.map((entry,i)=>{
  const next=entries[i+1];
  const end=entry.index>=0?entry.index+entry.matchLength:0;
  const until=next&&next.index>=end?next.index:raw.length;
  const detail=raw.slice(end,until).trim();
  return {product_id:entry.product_id,quantity:entry.quantity,detail:detail.slice(0,130)};
 });
}

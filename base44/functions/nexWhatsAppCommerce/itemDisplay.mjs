// One display format for saved orders and in-progress carts.
// Never changes persisted product names, selected options or prices.
const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const clean=(value,max=200)=>String(value??"").trim().slice(0,max);
const money=value=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(value));
const isFlavor=group=>/\bsabor(?:es)?\b/.test(normalize(group.group_name||group.name));
const isMilk=group=>/\bleite\b/.test(normalize(group.group_name||group.name));
const compact=value=>clean(value,110).replace(/\bcom\s+(?=\S)/gi,"c/ ").replace(/\bsem\s+leite\b/gi,"s/ Leite");
// Customer chooses flavor first; grouped options saved in a different order must
// not reorder the flavor after the milk in the customer-facing description.
export function compactChoiceNames(selected=[]){
 const groups=Array.isArray(selected)?selected:[];
 return [...groups].sort((a,b)=>Number(isFlavor(b))-Number(isFlavor(a))||
  Number(isMilk(a))-Number(isMilk(b))).flatMap(group=>
  (Array.isArray(group.options)?group.options:[]).map(option=>compact(option.name)).filter(Boolean));
}
export function compactItemName(item){
 const name=clean(item?.name);
 const values=compactChoiceNames(item?.selected_complements);
 return name+(values.length?" ("+values.join(" ")+")":"");
}
export function compactItemLine(item,{bullet=false,separator}={}){
 const qty=Number(item?.quantity);
 const label=(Number.isSafeInteger(qty)&&qty>0?qty:1)+"x "+clean(item?.name);
 const title=(bullet?"• ":"")+"*"+label+"*";
 const choices=compactChoiceNames(item?.selected_complements);
 const cost=item?.total!==null&&item?.total!==undefined&&Number.isFinite(Number(item.total))?
   (separator||" — ")+money(item.total):"";
 // Always put the item on its own line. Choices belong to that item, are
 // indented and italic in WhatsApp; no parentheses around complements.
 return choices.length?title+"\n   _"+choices.join(" ")+"_"+cost:title+cost;
}

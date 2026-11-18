// Source of truth for products, categories, groups and options offered by Sofia.
// Keep public predicates single-argument: Array.filter passes the array index
// as its second callback argument and must never change the time reference.
export function isPaused(row,now=Date.now()){
 const expires=Date.parse(row?.paused_until||"");
 return Number.isFinite(expires)&&expires>now;
}
const categoryOpenAt=(row,now)=>Boolean(row)&&row.active!==false&&!isPaused(row,now);
const sellableAt=(row,now)=>Boolean(row)&&row.active!==false&&row.available!==false&&
 !isPaused(row,now)&&(row.stock_enabled!==true||Number(row.stock_quantity||0)>0);
const optionAvailableAt=(row,now)=>Boolean(row)&&row.active!==false&&!isPaused(row,now);
export function isCategoryOpen(row){return categoryOpenAt(row,Date.now());}
export function isSellable(row){return sellableAt(row,Date.now());}
export function isOptionAvailable(row){return optionAvailableAt(row,Date.now());}
export function isComplementAvailable(row){return optionAvailableAt(row,Date.now());}
export function checkCategories(products,categories,now=Date.now()){
 const byId=new Map((categories||[]).map(c=>[String(c.id),c]));
 return (products||[]).every(p=>!p.category_id||categoryOpenAt(byId.get(String(p.category_id)),now));
}
export function sellableCatalog(products=[],categories=[],now=Date.now()){
 const byId=new Map((categories||[]).map(c=>[String(c.id),c]));
 return (products||[]).filter(p=>sellableAt(p,now)&&
  Number.isFinite(Number(p.price))&&Number(p.price)>=0&&Number(p.price)<=100000&&
  (!p.category_id||categoryOpenAt(byId.get(String(p.category_id)),now)));
}

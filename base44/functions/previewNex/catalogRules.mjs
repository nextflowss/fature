// Source of truth for items visible to the assistant. Paused categories,
// products, complement groups, options and items without stock are excluded.
// A time-limited pause ends automatically; an indefinite pause uses active
// or available=false and remains hidden until explicitly reactivated.
export function isPaused(row,now=Date.now()){
 const expires=Date.parse(row?.paused_until||"");
 return Number.isFinite(expires)&&expires>now;
}
export function isCategoryOpen(row,now=Date.now()){
 return Boolean(row)&&row.active!==false&&!isPaused(row,now);
}
export function isSellable(row,now=Date.now()){
 return Boolean(row)&&row.active!==false&&row.available!==false&&!isPaused(row,now)&&
  (row.stock_enabled!==true||Number(row.stock_quantity||0)>0);
}
export function isOptionAvailable(row,now=Date.now()){
 return Boolean(row)&&row.active!==false&&!isPaused(row,now);
}
export function isComplementAvailable(row,now=Date.now()){
 return Boolean(row)&&row.active!==false&&!isPaused(row,now);
}
export function checkCategories(products,categories,now=Date.now()){
 const byId=new Map((categories||[]).map(c=>[String(c.id),c]));
 return (products||[]).every(p=>!p.category_id||isCategoryOpen(byId.get(String(p.category_id)),now));
}
export function sellableCatalog(products=[],categories=[],now=Date.now()){
 const byId=new Map((categories||[]).map(c=>[String(c.id),c]));
 return (products||[]).filter(p=>isSellable(p,now)&&
  Number.isFinite(Number(p.price))&&Number(p.price)>=0&&Number(p.price)<=100000&&
  (!p.category_id||isCategoryOpen(byId.get(String(p.category_id)),now)));
}

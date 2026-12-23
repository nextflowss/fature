export function isPaused(row, now=Date.now()) {
  const expires=Date.parse(row?.paused_until||"");
  return Number.isFinite(expires)&&expires>now;
}
export function isCategoryOpen(row){return Boolean(row)&&row.active!==false&&!isPaused(row);}
export function isSellable(row){return row?.active!==false&&row?.available!==false&&!isPaused(row)&&(row?.stock_enabled!==true||Number(row.stock_quantity||0)>0);}
export function isOptionAvailable(row){return row?.active!==false&&!isPaused(row);}
export function isComplementAvailable(row){return row?.active!==false&&!isPaused(row);}
export function checkCategories(products,categories){
  const byId=new Map(categories.map(c=>[c.id,c]));
  return products.every(p=>!p.category_id||isCategoryOpen(byId.get(p.category_id)));
}

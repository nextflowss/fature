export const asArray = result => Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : []);
export const currency = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
export const qty = (value, decimals=3) => Number(Number(value||0).toFixed(decimals));
export const field = "w-full min-w-0 rounded-xl border border-white/10 bg-[#0b0e15] px-3 py-2.5 text-sm text-white placeholder:text-slate-600 outline-none focus:border-cyan-400/40";
export const isTimedPause = (row, now=Date.now()) => {
  const end=Date.parse(row?.paused_until||"");
  return Number.isFinite(end)&&end>now;
};
export const isGroupVisible = row => row?.active!==false && !isTimedPause(row);
export const isProductAvailable = (row, category) =>
  row?.active!==false && row?.available!==false && !isTimedPause(row) &&
  (row?.stock_enabled!==true || Number(row?.stock_quantity||0)>0) &&
  (!category || isGroupVisible(category));
export const isOptionActive = option => option?.active!==false&&!isTimedPause(option);
export const isComplementActive = group=>group?.active!==false&&!isTimedPause(group);
export const productState=(item,group)=> {
  if(item?.active===false) return {label:"Arquivado",color:"slate"};
  if(item?.available===false||isTimedPause(item)) return {label:"Pausado",color:"amber"};
  if(group&&!isGroupVisible(group)) return {label:"Grupo pausado",color:"amber"};
  if(item?.stock_enabled===true&&Number(item.stock_quantity||0)<=0) return {label:"Sem estoque",color:"rose"};
  if(item?.stock_enabled&&Number(item.stock_quantity||0)<=Number(item.min_stock_alert||0)) return {label:"Estoque baixo",color:"amber"};
  return {label:"Disponível",color:"emerald"};
};
export function normalizedRecipe(recipe=[]) {
  if(!Array.isArray(recipe)) return [];
  const unique=new Set();
  return recipe.map(row=>{
    const id=String(row.ingredient_id||"").trim();
    const amount=Number(row.quantity);
    if(!id||unique.has(id)||!Number.isFinite(amount)||(amount<0.001||amount>100000)) throw new Error("Ficha técnica: matéria-prima e quantidades válidas são obrigatórias e não podem repetir.");
    unique.add(id);
    return {ingredient_id:id,quantity:Math.round(amount*1000)/1000};
  });
}
export function recipeCapacity(recipe=[],ingredients=[]) {
  const byId=new Map(ingredients.map(row=>[row.id,row]));
  const rows=recipe.map(row=>{
    const ingredient=byId.get(row.ingredient_id);
    const need=Number(row.quantity||0),stock=Number(ingredient?.stock_quantity||0);
    return {ingredient_id:row.ingredient_id,name:ingredient?.name||"Ingrediente não encontrado",
      unit:ingredient?.unit||"",per_unit:need,stock,
      capacity:ingredient&&need>0?Math.floor((stock+1e-8)/need):0,
      cost:need*Number(ingredient?.cost_per_unit||0),
      missing:!ingredient||ingredient.active===false,
    };
  });
  return {rows,max_units:rows.length?Math.min(...rows.map(r=>r.capacity)):null,
    cost:qty(rows.reduce((total,row)=>total+row.cost,0),2),
    complete:rows.length>0&&rows.every(row=>!row.missing&&row.per_unit>0)};
}
export function pausePatch(entity,action,now=Date.now()){
  if(action==="resume") return entity==="product"?{available:true,paused_until:"1970-01-01T00:00:00.000Z"}:{active:true,paused_until:"1970-01-01T00:00:00.000Z"};
  if(action==="1h") return entity==="product"?{available:true,paused_until:new Date(now+3600000).toISOString()}:{active:true,paused_until:new Date(now+3600000).toISOString()};
  if(action==="3h") return entity==="product"?{available:true,paused_until:new Date(now+10800000).toISOString()}:{active:true,paused_until:new Date(now+10800000).toISOString()};
  if(action==="indefinite") return entity==="product"?{available:false,paused_until:"1970-01-01T00:00:00.000Z"}:{active:false,paused_until:"1970-01-01T00:00:00.000Z"};
  throw new Error("Ação de pausa inválida.");
}

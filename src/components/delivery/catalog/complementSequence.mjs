import {isComplementActive,isOptionActive} from "./catalogModel.mjs";

const priority = row => Number.isFinite(Number(row?.sort_order)) ? Number(row.sort_order) : 0;
const isUpsell = row => row?.is_upsell === true || /\bupsell\b/i.test(String(row?.name || ""));
const byOrder = (a,b) => priority(a)-priority(b)
  || String(a.name||"").localeCompare(String(b.name||""),"pt-BR")
  || String(a.id||"").localeCompare(String(b.id||""));

export function orderedComplementGroups(groups = [], productId) {
  return (Array.isArray(groups)?groups:[]).filter(group=>
    isComplementActive(group) && (group.product_ids||[]).includes(productId)
  ).sort((a,b)=>Number(isUpsell(a))-Number(isUpsell(b)) || byOrder(a,b)).map(group=>({
    ...group,
    options:(Array.isArray(group.options)?group.options:[]).filter(isOptionActive).sort(byOrder),
  }));
}
export function canCompleteGroup(group,optionIds=[]) {
  if(!group) return true;
  const options=Array.isArray(group.options)?group.options:[];
  const allowed=new Set(options.filter(isOptionActive).map(o=>String(o.id)));
  const ids=(Array.isArray(optionIds)?optionIds:[]).map(String);
  const count=ids.length;
  const min=Number(group.min_select??0),max=Number(group.max_select??1);
  return Number.isSafeInteger(min)&&Number.isSafeInteger(max)
    && min>=0&&max>=1&&max>=min&&max<=30
    &&count>=min&&count<=max&&new Set(ids).size===count
    &&ids.every(id=>allowed.has(id));
}

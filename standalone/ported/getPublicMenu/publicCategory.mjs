// Public response allowlist, independent of SDK field projection.
export function publicCategory(row){
 return {id:row.id,name:row.name,sort_order:row.sort_order,description:row.description,paused_until:row.paused_until,active:row.active};
}

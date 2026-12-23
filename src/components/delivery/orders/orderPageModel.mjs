// Faturê: validate the scoped page before exposing data. An array of exactly limit rows is not an end-of-history proof.
export function normalizeOrderPage(response,org,offset,limit){
 if(!org||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1)throw Error("PAGINATION_INVALID");
 const rows=Array.isArray(response)?response:response?.items;
 if(!Array.isArray(rows)||rows.length>limit)throw Error("ORDER_RESPONSE_INVALID");
 const ids=new Set();
 for(const row of rows){
  if(!row?.id||row.organization_id!==org||ids.has(String(row.id)))throw Error("ORDER_SCOPE_OR_DUPLICATE");
  ids.add(String(row.id));
 }
 const explicit=Array.isArray(response)?undefined:response?.has_more;
 const hasMore=explicit===true||(explicit!==false&&rows.length===limit);
 if(hasMore&&!rows.length)throw Error("ORDER_PAGINATION_EMPTY");
 return {items:rows,nextOffset:hasMore?offset+rows.length:undefined};
}

export function collectOrderPages(pages){
 const ids=new Set(),items=[];
 let overlap=false;
 for(const page of pages||[]){
  for(const row of page.items||[]){
   if(ids.has(String(row.id))){overlap=true;continue;}
   ids.add(String(row.id));items.push(row);
  }
 }
 return {items,overlap};
}

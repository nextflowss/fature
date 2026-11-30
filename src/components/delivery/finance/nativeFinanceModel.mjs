// Faturê: only confirmed native receipts.
export function moneyCents(value){if(value==null||value===""||typeof value==="boolean"||(typeof value==="string"&&!value.trim()))throw Error("Valor financeiro ausente.");const n=Number(value),c=Math.round(n*100);if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(c))throw Error("Valor financeiro inválido.");return c;}

export function paymentCode(value){return ({dinheiro:"01",pix:"17","cartão de crédito":"03","cartão de débito":"04","cartão":"card_unspecified"})[String(value||"").trim().toLocaleLowerCase("pt-BR")]||"unknown";}

export async function readOwnRows(entity,organizationId,filters={},options={}){
  if(!organizationId)throw Error("Empresa não informada.");
  const {pageSize=200,fields}=options;
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>1000)throw Error("Tamanho de página inválido.");
  const maxRows=20000,seen=new Set(),rows=[];
  for(let skip=0;skip<maxRows;){
    const query={...filters,organization_id:organizationId};
    const limit=Math.min(pageSize,maxRows-skip);
    const result=fields?await entity.filter(query,"-created_date",limit,skip,fields):await entity.filter(query,"-created_date",limit,skip);
    const batch=Array.isArray(result)?result:result?.items;
    if(!Array.isArray(batch)||batch.length>limit)throw Error("Resposta financeira inválida.");
    for(const row of batch){
      if(!row?.id||row.organization_id!==organizationId||seen.has(String(row.id)))throw Error("Consulta financeira inconsistente; atualize os dados.");
      seen.add(String(row.id));rows.push(row);
    }
    if(result?.has_more===false||batch.length<limit&&!result?.has_more)return rows;
    if(!batch.length)throw Error("Paginação incompleta.");
    skip+=batch.length;
  }
  throw Error("Limite financeiro atingido; o total não foi confirmado.");
}

export function buildNativeReceipts(nativeOrders,posSales,organizationId){
  if(!organizationId||!Array.isArray(nativeOrders)||!Array.isArray(posSales))throw Error("Consulta financeira inválida.");
  const receipts=[],seen=new Set();
  for(const [source,records] of [["native",nativeOrders],["pos",posSales]]){
    for(const record of records){
      if(record.organization_id!==organizationId||!record.id)throw Error("Registro financeiro fora da empresa.");
      if(record.payment_status!=="paid")continue;
      const id=source+":"+record.id;
      if(seen.has(id))throw Error("Registro financeiro repetido.");
      seen.add(id);
      if(record.status==="cancelled"||(source==="pos"&&(record.status!=="completed"||(record.sale_type==="table"&&record.table_status!=="closed"))))throw Error("Recebimento com situação conflitante.");
      if(!record.paid_at||!Number.isFinite(Date.parse(record.paid_at)))throw Error("Recebimento sem data de pagamento confirmada.");
      const total=moneyCents(record.total),fee=moneyCents(record.delivery_fee??0);
      const parts=source==="pos"&&Array.isArray(record.payment_parts)&&record.payment_parts.length?record.payment_parts.map(part=>({method:paymentCode(part.method),cents:moneyCents(part.amount)})):[{method:paymentCode(record.payment_method),cents:total}];
      if(parts.reduce((sum,part)=>sum+part.cents,0)!==total)throw Error("As parcelas de uma venda não conferem com o total.");
      const type=record.sale_type==="table"?"table":record.fulfillment_type||(source==="pos"?"counter":"unknown");
      const order={id,displayId:String(record.id).slice(-6).toUpperCase(),source,type,customer:record.customer_name||record.table_label||"",table:record.table_label||"",paidAt:record.paid_at,totalCents:total,feeCents:fee,items:Array.isArray(record.items)?record.items:[]};
      parts.forEach((part,index)=>receipts.push({id:id+":"+index,order,method:part.method,cents:part.cents}));
    }
  }
  return receipts;
}

export function summarizeReceipts(receipts){const ids=new Set(receipts.map(r=>r.order.id));const total=receipts.reduce((sum,r)=>sum+r.cents,0)/100;return {total,count:ids.size,average:ids.size?total/ids.size:0};}

// The overview only displays receipt totals, not customer or line-item details.
// Keep all fields required to validate payment state, total and split payments.
const OVERVIEW_RECEIPT_FIELDS=["id","organization_id","payment_status","status","paid_at","total","payment_method","delivery_fee","fulfillment_type"];
const OVERVIEW_POS_FIELDS=[...OVERVIEW_RECEIPT_FIELDS,"sale_type","table_status","payment_parts"];
const FINANCE_PAGE_SIZE=500;
export async function loadNativeData(entities,org,includePayables=false){
  const nativeOptions={pageSize:FINANCE_PAGE_SIZE,...(!includePayables?{fields:OVERVIEW_RECEIPT_FIELDS}:{})};
  const posOptions={pageSize:FINANCE_PAGE_SIZE,...(!includePayables?{fields:OVERVIEW_POS_FIELDS}:{})};
  const [native,pos,payables]=await Promise.all([
    readOwnRows(entities.NativeOrder,org,{payment_status:"paid"},nativeOptions),
    readOwnRows(entities.PosSale,org,{payment_status:"paid"},posOptions),
    includePayables?readOwnRows(entities.Payable,org,{}, {pageSize:FINANCE_PAGE_SIZE}):Promise.resolve([]),
  ]);
  for(const row of payables){if(row.status==="cancelled")continue;moneyCents(row.amount);if(row.status==="paid"&&(!row.paid_at||!Number.isFinite(Date.parse(row.paid_at))))throw Error("Despesa paga sem data de pagamento confirmada.");}
  return {receipts:buildNativeReceipts(native,pos,org),payables};
}

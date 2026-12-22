// Server-owned preparation deadline; it is fixed when an order is accepted.
export const DEFAULT_PREPARATION_MINUTES=30;
export const validPreparationMinutes=v=>Number.isInteger(v)&&v>=1&&v<=240;
export const preparationMinutes=v=>validPreparationMinutes(v)?v:DEFAULT_PREPARATION_MINUTES;
export function preparationDeadline(start,minutes){
 const timestamp=Date.parse(start);
 if(!Number.isFinite(timestamp))return null;
 return new Date(timestamp+preparationMinutes(minutes)*60000).toISOString();
}
export async function stampPreparationDeadline(c,org,id){
 const {rows}=await c.query("SELECT payload FROM lab_records WHERE organization_id=$1 AND kind='NativeOrder' AND id=$2",[org,id]);
 if(rows.length!==1||rows[0].payload.status!=="preparing")throw Error("Preparation source missing");
 const order=rows[0].payload;
 if(order.prep_due_at)return;
 const store=(await c.query("SELECT payload->'preparation_minutes' AS minutes FROM lab_records WHERE organization_id=$1 AND kind='StoreProfile'",[org])).rows[0];
 const minutes=preparationMinutes(store?.minutes),due=preparationDeadline(order.prep_started_at,minutes);
 if(!due)throw Error("Preparation start missing");
 const r=await c.query("UPDATE lab_records SET payload=payload||$1::jsonb,updated_at=GREATEST(clock_timestamp(),updated_at+interval '1 millisecond') WHERE organization_id=$2 AND kind='NativeOrder' AND id=$3 AND payload->>'status'='preparing'",[JSON.stringify({prep_target_minutes:minutes,prep_due_at:due}),org,id]);
 if(r.rowCount!==1)throw Error("Preparation deadline not saved");
}
export function preparationProjection(row,now){
 // Historical synthetic orders without snapshot use the original default.
 const due=row.prep_due_at??preparationDeadline(row.prep_started_at,row.prep_target_minutes);
 const ms=Date.parse(due)-now;
 if(!Number.isFinite(ms))return null;
 return {order_id:row.order_id,ticket_number:row.ticket_number,fulfillment_type:row.fulfillment_type,due_at:due,remaining_ms:ms,overdue:ms<=0};
}
export async function readOrderAlerts(c,org){
 // Return only operational metadata. Tenant-local event IDs are bigint strings.
 const {rows:received}=await c.query(
  "SELECT e.event_id::text AS event_id,e.order_id,e.fulfillment_type,e.created_at,r.payload->>'ticket_number' AS ticket_number FROM lab_order_events e JOIN lab_records r ON r.organization_id=e.organization_id AND r.id=e.order_id WHERE e.organization_id=$1 AND e.event_type='received' ORDER BY e.event_id DESC LIMIT 50",[org]);
 const {rows:active}=await c.query(
  "SELECT id AS order_id,payload->>'ticket_number' AS ticket_number,payload->>'fulfillment_type' AS fulfillment_type,payload->>'prep_started_at' AS prep_started_at,payload->>'prep_due_at' AS prep_due_at,payload->'prep_target_minutes' AS prep_target_minutes FROM lab_records WHERE organization_id=$1 AND kind='NativeOrder' AND payload->>'status'='preparing' ORDER BY created_at,id LIMIT 501",[org]);
 const now=Date.now(),preparing=active.slice(0,500).map(row=>preparationProjection(row,now)).filter(Boolean).sort((a,b)=>a.remaining_ms-b.remaining_ms);
 return {received,preparing,server_now:new Date(now).toISOString(),preparing_truncated:active.length>500,missing_deadline:Math.min(active.length,500)-preparing.length};
}

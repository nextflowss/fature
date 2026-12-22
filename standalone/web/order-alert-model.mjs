// No customer data or messages are persisted in browser storage. Only per-user
// cursors, active overdue IDs and an audio preference.
export const initialAlertState=()=>({seen:null,read:"0",late:[],sound:null});
const cursor=v=>typeof v==="string"&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&BigInt(v)<=9223372036854775807n;
const id=v=>typeof v==="string"&&v.length>0&&v.length<=120;
export function normalizeAlertState(value){
 if(!value||typeof value!=="object")return initialAlertState();
 return {seen:cursor(value.seen)?value.seen:null,read:cursor(value.read)?value.read:"0",
  late:Array.isArray(value.late)?[...new Set(value.late.filter(id))].slice(0,500):[],
  sound:typeof value.sound==="boolean"?value.sound:null};
}
export const greaterCursor=(a,b)=>cursor(a)&&cursor(b)&&BigInt(a)>BigInt(b);
export function planOrderAlerts(previous,snapshot){
 const state=normalizeAlertState(previous);
 const received=snapshot.received??[],preparing=snapshot.preparing??[];
 const latest=received.reduce((m,e)=>greaterCursor(e.event_id,m)?e.event_id:m,"0");
 // First visit shows recent history, without replaying historical arrival alarms.
 // Subsequent visits resume from the saved browser/account cursor.
 const newOrders=state.seen===null?[]:received.filter(e=>greaterCursor(e.event_id,state.seen));
 const overdue=preparing.filter(o=>o.overdue===true);
 const newOverdue=overdue.filter(o=>!state.late.includes(o.order_id));
 return {newOrders,newOverdue,next:{...state,seen:greaterCursor(state.seen,latest)?state.seen:latest,late:overdue.map(o=>o.order_id)}};
}
export const unreadOrders=(items,read)=>items.filter(e=>greaterCursor(e.event_id,read)).length;
export function markOrdersRead(state,items){
 return {...state,read:items.reduce((max,e)=>greaterCursor(e.event_id,max)?e.event_id:max,state.read)};
}
export const ALERT_TONES=Object.freeze({
 new:Object.freeze([[0,660,0.19],[0.32,880,0.22],[0.66,1040,0.28],[1.06,880,0.26]].map(Object.freeze)),
 overdue:Object.freeze([[0,370,0.22],[0.34,310,0.32]].map(Object.freeze))
});
export function playAlertTones(context,kind,offset=0){
 if(context?.state!=="running"||!Object.hasOwn(ALERT_TONES,kind))return false;
 const start=context.currentTime+0.03+offset;
 for(const [delay,frequency,duration] of ALERT_TONES[kind]){
  const osc=context.createOscillator(),gain=context.createGain(),at=start+delay;
  osc.type="sine";osc.frequency.value=frequency;
  gain.gain.setValueAtTime(0.0001,at);
  gain.gain.exponentialRampToValueAtTime(0.06,at+0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001,at+duration);
  osc.connect(gain);gain.connect(context.destination);
  osc.onended=()=>{osc.disconnect();gain.disconnect();};osc.start(at);osc.stop(at+duration+0.01);
 }
 return true;
}

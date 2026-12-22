import React,{useEffect,useRef,useState} from "react";
import {Bell,Clock3,Volume2,VolumeX} from "lucide-react";
import {toast} from "sonner";
import {getOrderAlerts} from "./client.mjs";
import {initialAlertState,normalizeAlertState,planOrderAlerts,unreadOrders,markOrdersRead,playAlertTones} from "./order-alert-model.mjs";
const types={delivery:"Delivery",pickup:"Retirada",table:"Mesa"};
const number=o=>o.ticket_number||String(o.order_id).slice(-6).toUpperCase();
const time=v=>new Date(v).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
const read=(key,fallback)=>{try{const value=localStorage.getItem(key);return value===null?fallback:normalizeAlertState(JSON.parse(value));}catch{return fallback;}};
const write=(key,state)=>{try{localStorage.setItem(key,JSON.stringify(state));}catch{/* visual alerts still work for this session */}};
const countdown=o=>o.overdue?Math.max(1,Math.ceil(-o.remaining_ms/60000))+" min de atraso":Math.max(1,Math.ceil(o.remaining_ms/60000))+" min restantes";
export default function OrderAlerts({user,onOpenOrders}){
 const key="fature:order-alerts:v1:"+user.organization_id+":"+user.id;
 const [state,setState]=useState(()=>read(key,initialAlertState())),stateRef=useRef(state);
 const [snapshot,setSnapshot]=useState(null),[failure,setFailure]=useState(false),[open,setOpen]=useState(false),[showPrep,setShowPrep]=useState(false);
 const [audioReady,setAudioReady]=useState(false),[audioUnavailable,setAudioUnavailable]=useState(false);
 const audio=useRef(null),navigate=useRef(onOpenOrders),mounted=useRef(false),toastIds=useRef(new Set());
 navigate.current=onOpenOrders;
 const update=next=>{stateRef.current=next;write(key,next);setState(next);};
 async function unlock(preview=false){
  try{
   const Audio=window.AudioContext||window.webkitAudioContext;
   if(!Audio){if(mounted.current)setAudioUnavailable(true);return false;}
   if(!audio.current||audio.current.state==="closed"){
    const context=new Audio();audio.current=context;
    context.onstatechange=()=>{if(mounted.current&&audio.current===context)setAudioReady(context.state==="running");};
   }
   // Called synchronously from a user gesture, before the first await.
   if(audio.current.state!=="running")await audio.current.resume();
   if(!mounted.current)return false;
   const ready=audio.current.state==="running";setAudioReady(ready);
   if(ready&&preview)playAlertTones(audio.current,"new");
   return ready;
  }catch{if(mounted.current)setAudioReady(false);return false;}
 }
 useEffect(()=>{
  mounted.current=true;let alive=true,timer;
  // A previously enabled preference survives reloads. Some browsers still
  // require a fresh page gesture to resume the audio context.
  const gesture=()=>{if(stateRef.current.sound===true&&audio.current?.state!=="running")void unlock();};
  window.addEventListener("pointerdown",gesture,{once:true});
  const onStorage=e=>{if(e.key===key){const next=read(key,stateRef.current);stateRef.current=next;setState(next);}};
  window.addEventListener("storage",onStorage);
  const notify=(kind,items)=>{
   if(!items.length)return;
   const arrival=kind==="new",one=items.length===1,first=items[0];
   const notice=arrival?(one?"Novo pedido #"+number(first):items.length+" novos pedidos"):(one?"Pedido #"+number(first)+" atrasado":items.length+" pedidos com preparo atrasado");
   const toastId=toast[arrival?"success":"warning"](notice,{description:one?(types[first.fulfillment_type]??"Pedido")+(arrival?" · Confira a fila de pedidos.":" · "+countdown(first)):"Confira o painel de pedidos.",duration:7000,action:{label:"Ver pedidos",onClick:()=>navigate.current()}});
   toastIds.current.add(toastId);
   if(toastIds.current.size>100)toastIds.current.delete(toastIds.current.values().next().value);
  };
  async function poll(){
   try{
    const data=await getOrderAlerts();if(!alive)return;
    const current=read(key,stateRef.current),plan=planOrderAlerts(current,data);
    update(plan.next);setSnapshot(data);setFailure(false);
    notify("new",plan.newOrders);notify("overdue",plan.newOverdue);
    if(current.sound===true&&audio.current?.state==="running"){
     if(plan.newOrders.length)playAlertTones(audio.current,"new");
     if(plan.newOverdue.length)playAlertTones(audio.current,"overdue",plan.newOrders.length?1.5:0);
    }
   }catch{if(alive)setFailure(true);}
   finally{if(alive)timer=setTimeout(poll,4000);}
  }
  void poll();
  return()=>{
   alive=false;mounted.current=false;clearTimeout(timer);
   window.removeEventListener("pointerdown",gesture);window.removeEventListener("storage",onStorage);
   for(const id of toastIds.current)toast.dismiss(id);toastIds.current.clear();
   const active=audio.current;audio.current=null;if(active&&active.state!=="closed"){active.onstatechange=null;void active.close().catch(()=>{});}
  };
 },[key]);
 async function toggleSound(){
  const current=read(key,stateRef.current);
  if(current.sound===true&&audioReady){
   update({...current,sound:false});setAudioReady(false);
   const active=audio.current;audio.current=null;
   if(active&&active.state!=="closed"){active.onstatechange=null;await active.close().catch(()=>{});}
   return;
  }
  update({...current,sound:true});
  await unlock(true);
 }
 const items=snapshot?.received??[],preparing=snapshot?.preparing??[],late=preparing.filter(o=>o.overdue).length;
 const unread=unreadOrders(items,state.read);
 const soundLabel=audioUnavailable?"Som indisponível":state.sound===true?(audioReady?"Silenciar alertas":"Liberar som"):"Ativar som";
 const button="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm";
 return <section aria-label="Alertas de pedidos" className="mb-4 grid gap-2">
 <div className="flex flex-wrap items-center gap-2">
  <button type="button" className={button} aria-expanded={open} aria-controls="order-notification-list" onClick={()=>setOpen(v=>!v)}><Bell aria-hidden="true" size={17}/> Notificações <span aria-label={unread+" não lidas"} className="rounded-full bg-cyan-400 px-2 py-0.5 text-xs font-bold text-slate-950">{unread}</span></button>
  <button type="button" className={button} onClick={()=>setShowPrep(v=>!v)} aria-expanded={showPrep} aria-controls="order-prep-list"><Clock3 size={17} aria-hidden="true"/> Em preparo: {preparing.length}{late>0&&<span className="font-semibold text-rose-300">· {late} em atraso</span>}</button>
  <button type="button" className={button} onClick={toggleSound} disabled={audioUnavailable}>{state.sound===true&&audioReady?<Volume2 size={17} aria-hidden="true"/>:<VolumeX size={17} aria-hidden="true"/>}{soundLabel}</button>
  {failure&&<span role="status" className="text-xs text-amber-300">Alertas temporariamente indisponíveis. Tentando reconectar.</span>}
  {!snapshot&&!failure&&<span className="text-xs text-slate-400">Sincronizando alertas…</span>}
 </div>
 {snapshot?.preparing_truncated&&<p role="status" className="text-xs text-amber-300">Exibindo os primeiros 500 preparos. Confira a fila completa.</p>}
 {snapshot?.missing_deadline>0&&<p role="status" className="text-xs text-amber-300">{snapshot.missing_deadline} preparo(s) sem prazo válido. Confira a fila.</p>}
 {open&&<div id="order-notification-list" className="max-w-xl rounded-xl border border-white/10 bg-[#151922] p-3">
 <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Pedidos recebidos</h2><button type="button" className="text-sm text-cyan-300 disabled:text-slate-500" disabled={!unread} onClick={()=>update(markOrdersRead(read(key,stateRef.current),items))}>Marcar como lidas</button></div>
 {items.length===0?<p className="text-sm text-slate-400">{snapshot?"Nenhum pedido recente.":"Aguardando sincronização."}</p>:<ul className="max-h-64 divide-y divide-white/10 overflow-y-auto">{items.map(e=><li key={e.event_id} className="flex items-center justify-between gap-3 py-2 text-sm"><div><div className="font-medium">Pedido #{number(e)}</div><div className="text-xs text-slate-400">{types[e.fulfillment_type]??"Pedido"} · {time(e.created_at)}</div></div>{unreadOrders([e],state.read)>0&&<span className="rounded bg-cyan-400/15 px-2 py-1 text-xs text-cyan-300">Nova</span>}</li>)}</ul>}
 <p className="mt-2 text-xs text-slate-400">Últimos 50 pedidos recebidos.</p>
 </div>}
 {showPrep&&<div id="order-prep-list" className="max-w-xl rounded-xl border border-white/10 bg-[#151922] p-3"><h2 className="mb-2 font-semibold">Prazos de preparo</h2>{preparing.length===0?<p className="text-sm text-slate-400">Nenhum pedido em preparo.</p>:<ul className="max-h-64 divide-y divide-white/10 overflow-y-auto">{preparing.map(o=><li key={o.order_id} className="flex justify-between gap-2 py-2 text-sm"><span>Pedido #{number(o)} · {types[o.fulfillment_type]??"Pedido"}</span><span className={o.overdue?"font-bold text-rose-300":"text-slate-300"}>{countdown(o)}</span></li>)}</ul>}</div>}
 </section>;
}

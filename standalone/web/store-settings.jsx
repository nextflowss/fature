import React,{useEffect,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {getStoreSettings,saveStoreSettings} from "./client.mjs";
const payments=["PIX","Dinheiro","Cartão","Cartão de crédito","Cartão de débito"];
function Field({label,value,onChange,type="text",...rest}){return <label className="grid gap-1 text-sm">{label}<input className="rounded-lg border border-white/15 bg-[#0c1018] p-3" type={type} value={value??""} onChange={e=>onChange(e.target.value)} {...rest}/></label>;}
export default function StoreSettings({organizationId}){
 const query=useQuery({queryKey:["native-store-settings",organizationId],queryFn:getStoreSettings,retry:false,refetchOnWindowFocus:false});
 const [form,setForm]=useState(null),[revision,setRevision]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 useEffect(()=>{if(query.data){setForm(query.data.data);setRevision(query.data.updated_date);}},[query.data]);
 const set=(k,value)=>setForm(old=>({...old,[k]:value}));
 async function save(e){
  e.preventDefault();if(busy||!form)return;
  setBusy(true);setError("");setNotice("");
  try{
   await saveStoreSettings(organizationId,{...form,preparation_minutes:Number(form.preparation_minutes),min_order_value:Number(form.min_order_value),delivery_fee_default:(form.delivery_fee_default===""||form.delivery_fee_default===null)?null:Number(form.delivery_fee_default),whatsapp_number:""},revision);
   const result=await query.refetch();if(result.isError)throw Error("Alteração salva, mas não foi possível recarregar. Atualize antes de editar.");
   setNotice("Configurações salvas.");
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 if(query.isLoading)return <p>Carregando configurações...</p>;
 if(query.isError||!form)return <p role="alert">Não foi possível carregar a loja. <button type="button" onClick={()=>query.refetch()}>Tentar novamente</button></p>;
 const text=(label,key,props={})=><Field key={key} label={label} value={form[key]} onChange={v=>set(key,v)} {...props}/>;
 return <section className="max-w-3xl"><h2 className="mb-4 text-xl font-bold">Configurações da loja</h2><form onSubmit={save} className="grid gap-4">
 <fieldset disabled={busy} className="grid gap-3 rounded-2xl border border-white/10 p-4"><legend>Loja</legend>
 {text("Nome do estabelecimento","display_name",{required:true,minLength:2,maxLength:100})}
 {text("Link curto do cardápio","public_slug",{required:true,minLength:3,maxLength:60,pattern:"[a-z0-9][a-z0-9-]{2,59}"})}
 {text("Telefone de contato","phone",{type:"tel"})}
 {text("Cor principal","primary_color",{type:"color"})}
 <p className="text-sm text-slate-400">Configure o catálogo antes de abrir a loja para pedidos.</p>
 {[[ "is_open","Loja aberta para pedidos"],["accept_delivery","Delivery"],["accept_pickup","Retirada"],["accept_dine_in","Pedidos na mesa"]].map(([k,label])=><label key={k} className="flex items-center gap-2"><input type="checkbox" checked={form[k]} onChange={e=>set(k,e.target.checked)}/>{label}</label>)}
 </fieldset>
 <fieldset disabled={busy} className="grid gap-3 rounded-2xl border border-white/10 p-4"><legend>Valores e pagamento</legend>
 {text("Pedido mínimo (R$)","min_order_value",{type:"number",min:0,max:100000,step:"0.01",required:true})}
 {text("Taxa padrão de entrega (R$)","delivery_fee_default",{type:"number",min:0,max:1000,step:"0.01"})}
 {text("Previsão de entrega","estimated_delivery_time",{maxLength:50})}
 {text("Tempo de preparo (minutos)","preparation_minutes",{type:"number",min:1,max:240,step:1,required:true})}
 <p className="text-sm text-slate-400">O alerta de atraso conta a partir do aceite do pedido. Alterações valem para os próximos aceites.</p>
 {payments.map(p=><label key={p} className="flex items-center gap-2"><input type="checkbox" checked={form.payment_methods.includes(p)} onChange={e=>set("payment_methods",e.target.checked?[...form.payment_methods,p]:form.payment_methods.filter(x=>x!==p))}/>{p}</label>)}
 </fieldset>
 {error&&<p role="alert">{error} <button type="button" onClick={()=>query.refetch()}>Recarregar loja</button></p>}{notice&&<p role="status">{notice}</p>}
 <button type="submit" disabled={busy} className="rounded-xl bg-cyan-400 p-3 font-bold text-slate-950">{busy?"Salvando...":"Salvar configurações"}</button>
 </form></section>;
}


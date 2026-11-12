import { useState } from "react";
import { CalendarClock, ContactRound, MapPin, Search, UserRound, UtensilsCrossed, ChevronDown } from "lucide-react";
import { POS_MODES, inputClass } from "./posModel.mjs";

const LABEL="block text-[11px] font-semibold uppercase tracking-wide text-slate-400";
const Field=({label,required=false,children})=><label className={LABEL}>{label}{required&&<span className="ml-1 text-rose-400">*</span>}{children}</label>;

export default function PosCustomerForm({
  draft, onMode, onCustomer, onLookup, onOpenTable, openTables=[], onSelectTable,
  canEdit=true, customerBusy=false, tableBusy=false,
}) {
  const [advanced,setAdvanced]=useState(false);
  const [showTables,setShowTables]=useState(false);
  const {mode,customer,savedTable}=draft;
  const change=(key,value)=>onCustomer(key,value);
  const isDelivery=mode==="delivery", isPickup=mode==="pickup", isTable=mode==="table", isCounter=mode==="counter";
  const allowPhone=!isCounter;
  return <div className="rounded-2xl border border-white/10 bg-[#151922] p-3 sm:p-4">
    <div className="mb-4 flex items-center gap-2"><UserRound className="h-4 w-4 text-cyan-300"/><h3 className="font-semibold text-white">Cliente e modalidade</h3></div>
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de pedido">
      {POS_MODES.map(entry=><button key={entry.id} disabled={!canEdit||Boolean(savedTable)} type="button" role="radio" aria-checked={mode===entry.id} onClick={()=>onMode(entry.id)} className={"min-h-10 rounded-xl border px-2 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 "+(mode===entry.id?"border-cyan-400/50 bg-cyan-400/15 text-cyan-200":"border-white/10 bg-[#0f131b] text-slate-300 hover:border-white/25")}>{entry.label}</button>)}
    </div>
    {savedTable && <div className="mt-3 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-2 text-xs font-medium text-emerald-300">Comanda aberta: {savedTable.table_label}</div>}
    <div className="mt-4 space-y-3">
      {isTable && <>
        <Field label="Número mesa / comanda" required>
          <input maxLength={60} disabled={Boolean(savedTable)||!canEdit} value={customer.table_label} onChange={e=>change("table_label",e.target.value)} placeholder="Ex.: Mesa 03" className={"mt-1 "+inputClass} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>setShowTables(v=>!v)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 text-xs font-semibold text-amber-200"><UtensilsCrossed className="h-4 w-4"/>Mapa de mesas</button>
          {!savedTable && <button type="button" disabled={!canEdit||!customer.table_label.trim()||tableBusy} onClick={onOpenTable} className="min-h-9 flex-1 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 text-xs font-semibold text-cyan-200 disabled:opacity-40">{tableBusy?"Abrindo...":"Abrir mesa"}</button>}
        </div>
        {showTables && <div className="max-h-44 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-[#0b0f16] p-2">
          {openTables.length===0?<p className="p-2 text-xs text-slate-500">Nenhuma mesa aberta.</p>:openTables.map(table=><button key={table.id} type="button" onClick={()=>{onSelectTable(table);setShowTables(false);}} className={"flex w-full items-center justify-between gap-2 rounded-lg border p-2 text-left text-xs "+(table.id===savedTable?.id?"border-emerald-400/30 bg-emerald-400/10 text-emerald-200":"border-white/10 text-slate-300 hover:bg-white/5")}>
            <span className="font-semibold">{table.table_label}</span><span className="text-slate-400">{(table.items||[]).reduce((n,i)=>n+Number(i.quantity||0),0)} itens</span>
          </button>)}
        </div>}
      </>}
      {!isCounter && !isTable && <div className="space-y-3">
        <Field label="Telefone com DDD" required>
          <div className="mt-1 flex gap-2">
            <input inputMode="tel" autoComplete="tel" maxLength={18} value={customer.phone} onChange={e=>change("phone",e.target.value)} placeholder="(98) 99999-9999" className={inputClass}/>
            <button type="button" disabled={!canEdit||customerBusy} onClick={onLookup} aria-label="Buscar cliente pelo telefone" className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200 disabled:opacity-40">{customerBusy?<ContactRound className="h-4 w-4 animate-pulse"/>:<Search className="h-4 w-4"/>}</button>
          </div>
        </Field>
        <Field label="Nome" required><input autoComplete="name" maxLength={180} value={customer.name} onChange={e=>change("name",e.target.value)} placeholder="Nome do cliente" className={"mt-1 "+inputClass}/></Field>
      </div>}
      {(isCounter||isTable)&& <Field label="Nome do cliente (opcional)"><input maxLength={180} value={customer.name} onChange={e=>change("name",e.target.value)} placeholder="Ex.: Maria" className={"mt-1 "+inputClass}/></Field>}
      {isTable&&<Field label="Telefone com DDD (opcional)">
        <div className="mt-1 flex gap-2"><input inputMode="tel" maxLength={18} value={customer.phone} onChange={e=>change("phone",e.target.value)} placeholder="(98) 99999-9999" className={inputClass}/><button disabled={!canEdit||customerBusy} onClick={onLookup} className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200"><Search className="h-4 w-4"/></button></div>
      </Field>}
      {isDelivery && <div className="space-y-3 rounded-xl border border-white/10 bg-black/15 p-3">
        <div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-cyan-300"/><h4 className="text-xs font-semibold text-slate-200">Endereço de entrega</h4></div>
        <Field label="Bairro / condomínio" required><input maxLength={150} value={customer.district} onChange={e=>change("district",e.target.value)} placeholder="Informe o bairro" className={"mt-1 "+inputClass}/></Field>
        <Field label="Rua" required><input maxLength={250} value={customer.street} onChange={e=>change("street",e.target.value)} placeholder="Rua ou avenida" className={"mt-1 "+inputClass}/></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Número" required><input maxLength={50} value={customer.number} onChange={e=>change("number",e.target.value)} placeholder="Nº" className={"mt-1 "+inputClass}/></Field>
          <Field label="Complemento"><input maxLength={250} value={customer.reference} onChange={e=>change("reference",e.target.value)} placeholder="Apto / referência" className={"mt-1 "+inputClass}/></Field>
        </div>
        {customer.customer_record_id && <label className="flex items-center gap-2 text-xs text-slate-400"><input type="checkbox" checked={customer.default_address} onChange={e=>change("default_address",e.target.checked)} className="accent-cyan-400"/> Atualizar o endereço padrão deste cliente</label>}
      </div>}
      {!isTable&&<Field label="Agendar pedido (opcional)">
        <div className="relative mt-1"><CalendarClock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500"/><input type="datetime-local" value={customer.scheduled_at} onChange={e=>change("scheduled_at",e.target.value)} className={inputClass+" pl-10 [color-scheme:dark]"}/></div>
      </Field>}
      <button type="button" onClick={()=>setAdvanced(v=>!v)} aria-expanded={advanced} className="flex w-full items-center justify-between border-t border-white/10 pt-3 text-xs font-medium text-slate-400 hover:text-white">
        Dados adicionais (opcionais)<ChevronDown className={"h-4 w-4 transition "+(advanced?"rotate-180":"")}/>
      </button>
      {advanced&&<div className="space-y-3">
        {!isCounter&&<Field label="Aniversário"><input type="date" value={customer.birthday} onChange={e=>change("birthday",e.target.value)} className={inputClass+" mt-1 [color-scheme:dark]"}/></Field>}
        {!isCounter&&<Field label="E-mail"><input type="email" value={customer.email} maxLength={180} onChange={e=>change("email",e.target.value)} placeholder="email@exemplo.com" className={"mt-1 "+inputClass}/></Field>}
        <Field label="CPF"><input inputMode="numeric" maxLength={14} value={customer.cpf} onChange={e=>change("cpf",e.target.value)} placeholder="000.000.000-00" className={"mt-1 "+inputClass}/></Field>
      </div>}
    </div>
  </div>;
}

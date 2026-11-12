import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Plus, Tag, X } from "lucide-react";
import { inputClass, money } from "./posModel.mjs";

const asArray=res=>Array.isArray(res)?res:res?.items||[];
export default function PosCouponsPanel({organizationId,onClose}) {
  const cache=useQueryClient();
  const [saving,setSaving]=useState(false);
  const [code,setCode]=useState("");
  const [kind,setKind]=useState("percent");
  const [value,setValue]=useState("");
  const [minOrder,setMinOrder]=useState("");
  const coupons=useQuery({
    queryKey:["pos-coupons",organizationId],enabled:!!organizationId,
    queryFn:async()=>asArray(await base44.entities.PosCoupon.filter({organization_id:organizationId},{sort:"-created_date",limit:200})),
    staleTime:10000,
  });
  const add=async event=>{
    event.preventDefault();
    const normalized=code.toUpperCase().trim();
    if(!/^[A-Z0-9_-]{3,30}$/.test(normalized)){toast.error("Código: 3 a 30 letras, números, hífen ou underline.");return;}
    const rate=Number(value);
    if(!Number.isFinite(rate)||rate<=0||kind==="percent"&&rate>100){toast.error("Informe um desconto válido.");return;}
    setSaving(true);
    try{
      const duplicates=asArray(await base44.entities.PosCoupon.filter({organization_id:organizationId,code:normalized},{limit:2}));
      if(duplicates.length)throw new Error("Já existe um cupom com esse código.");
      await base44.entities.PosCoupon.create({organization_id:organizationId,code:normalized,discount_type:kind,value:rate,min_order:Number(minOrder)||0,active:true});
      setCode("");setValue("");setMinOrder("");setKind("percent");
      await cache.invalidateQueries({queryKey:["pos-coupons",organizationId]});
      toast.success("Cupom cadastrado.");
    }catch(e){toast.error(e?.message||"Não foi possível salvar o cupom.");}
    finally{setSaving(false);}
  };
  const toggle=async coupon=>{
    setSaving(true);
    try{
      await base44.entities.PosCoupon.update(coupon.id,{active:coupon.active===false});
      await cache.invalidateQueries({queryKey:["pos-coupons",organizationId]});
      toast.success("Disponibilidade do cupom atualizada.");
    }catch(e){toast.error(e?.message||"Não foi possível atualizar.");}
    finally{setSaving(false);}
  };
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)onClose();}}>
    <div role="dialog" aria-modal="true" aria-label="Gerenciar cupons do PDV" className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-white/10 bg-[#151922] shadow-2xl sm:rounded-2xl">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 p-4"><h3 className="flex items-center gap-2 font-semibold text-white"><Tag className="h-4 w-4 text-cyan-300"/>Cupons do PDV</h3><button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-slate-400 hover:text-white"><X className="h-5 w-5"/></button></div>
      <div className="min-h-0 space-y-5 overflow-y-auto p-4">
        <form onSubmit={add} className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3">
          <h4 className="text-xs font-semibold text-slate-200">Criar novo cupom</h4>
          <label className="block text-[11px] text-slate-400">Código<input required maxLength={30} value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="EX.: BEMVINDO10" className={inputClass+" mt-1 uppercase"}/></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] text-slate-400">Tipo<select value={kind} onChange={e=>setKind(e.target.value)} className={inputClass+" mt-1"}><option value="percent">Percentual (%)</option><option value="fixed">Valor fixo (R$)</option></select></label>
            <label className="block text-[11px] text-slate-400">Valor<input required type="number" min="0.01" step="0.01" value={value} onChange={e=>setValue(e.target.value)} placeholder="10" className={inputClass+" mt-1"}/></label>
          </div>
          <label className="block text-[11px] text-slate-400">Compra mínima (R$)<input type="number" min="0" step="0.01" value={minOrder} onChange={e=>setMinOrder(e.target.value)} placeholder="0,00" className={inputClass+" mt-1"}/></label>
          <button type="submit" disabled={saving} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"><Plus className="h-4 w-4"/>Cadastrar cupom</button>
        </form>
        <section className="space-y-2"><h4 className="text-xs font-semibold text-slate-200">Cupons cadastrados</h4>
          {coupons.isLoading&&<p className="py-4 text-center text-xs text-slate-500">Carregando cupons...</p>}
          {coupons.isError&&<p role="alert" className="text-xs text-rose-300">Falha ao carregar os cupons.</p>}
          {!coupons.isLoading&&(coupons.data||[]).length===0&&<p className="py-4 text-center text-xs text-slate-500">Nenhum cupom cadastrado.</p>}
          {(coupons.data||[]).map(coupon=><div key={coupon.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold tracking-wide text-slate-100">{coupon.code}</p><p className="mt-0.5 text-[11px] text-slate-400">{coupon.discount_type==="percent"?Number(coupon.value)+"% de desconto":money.format(Number(coupon.value))+" de desconto"} · mínimo {money.format(Number(coupon.min_order||0))}</p></div>
            <button type="button" disabled={saving} onClick={()=>toggle(coupon)} className={"min-h-9 rounded-lg border px-3 text-xs font-semibold "+(coupon.active===false?"border-slate-500/25 bg-slate-500/10 text-slate-300":"border-emerald-400/25 bg-emerald-400/10 text-emerald-300")}>{coupon.active===false?"Reativar":"Ativo · pausar"}</button>
          </div>)}
        </section>
        <p className="text-[11px] leading-4 text-slate-500">Cupons são conferidos novamente no servidor ao salvar ou finalizar a venda. Os descontos são registrados no pedido.</p>
      </div>
    </div>
  </div>;
}

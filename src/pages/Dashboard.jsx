import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LayoutDashboard, ShoppingBag, Monitor, Package, WalletCards, Receipt, Boxes, Bot, Store, CalendarDays, Database, ChevronRight, LogOut, Menu, X, RefreshCw, Instagram, MessageCircle, CircleDollarSign } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { queryClientInstance } from "@/lib/query-client";
import { useAuth } from "@/lib/AuthContext";
import { toast } from "sonner";
import { activeSubscriptions, needsCoreData, sectionDataKey, getClientNetworkHints, shouldWarmSection } from "@/components/delivery/performance/sectionLoadModel.mjs";
import { prefetchSectionData } from "@/components/delivery/performance/prefetchSectionData.mjs";
import { loadNativeData, summarizeReceipts, moneyCents } from "@/components/delivery/finance/nativeFinanceModel.mjs";
import LoadingState from "@/components/delivery/performance/LoadingState";
import AppLoadBoundary from "@/components/delivery/performance/AppLoadBoundary";
import QuickNavSearch from "@/components/delivery/QuickNavSearch";
import FinancePanel from "@/components/delivery/FinancePanel";
import SettingsErrorBoundary from "@/components/delivery/store/SettingsErrorBoundary";
const OrdersWorkspace = lazy(() => import("@/components/delivery/OrdersWorkspace"));
const PosPanel = lazy(() => import("@/components/delivery/PosPanel"));
const PosReportPanel = lazy(() => import("@/components/delivery/PosReportPanel"));
const ProductsPanel = lazy(() => import("@/components/delivery/ProductsPanel"));
const StorePanel = lazy(() => import("@/components/delivery/StorePanel"));
const NexPanel = lazy(() => import("@/components/delivery/nex/NexPanel"));
const ServiceRequestsPanel = lazy(() => import("@/components/delivery/store/ServiceRequestsPanel"));
const sectionModules={orders:()=>import("@/components/delivery/OrdersWorkspace"),pos:()=>import("@/components/delivery/PosPanel"),pos_report:()=>import("@/components/delivery/PosReportPanel"),products:()=>import("@/components/delivery/ProductsPanel"),stock:()=>import("@/components/delivery/ProductsPanel"),store:()=>import("@/components/delivery/StorePanel"),nex:()=>import("@/components/delivery/nex/NexPanel"),appointments:()=>import("@/components/delivery/store/ServiceRequestsPanel")};
const EMPTY_DATA=Object.freeze({receipts:[],payables:[]});
const money = new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"});
const dateKeyFormatter = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit",day:"2-digit"});
const dayKey = value => {if(!value)return "";if(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value;try{return dateKeyFormatter.format(new Date(value));}catch{return "";}};
const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Fortaleza",dateStyle:"short",timeStyle:"short"});
const safeDate = value => dateTimeFormatter.format(new Date(value));
const productPeriodOptions = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "7d", label: "Últimos 7 dias" },
  { value: "30d", label: "Últimos 30 dias" },
  { value: "month", label: "Mês atual" },
  { value: "custom", label: "Período personalizado" },
  { value: "all", label: "Todo o histórico" },
];
const matchesProductPeriod = (value, period, customStart = "", customEnd = "") => {
  if (period === "all") return true;
  const key = dayKey(value);
  const current = dayKey(new Date());
  if (!key) return false;
  if (period === "today") return key === current;
  if (period === "yesterday") {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return key === dayKey(yesterday);
  }
  if (period === "month") return key.slice(0, 7) === current.slice(0, 7);
  if (period === "custom") {
    if (!customStart && !customEnd) return false;
    const first = customStart || customEnd;
    const last = customEnd || customStart;
    const start = first <= last ? first : last;
    const end = first <= last ? last : first;
    return key >= start && key <= end;
  }
  const days = period === "7d" ? 7 : 30;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - (days - 1));
  return key >= dayKey(cutoff) && key <= current;
};
const formatInputDate = (value) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};

const nav = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  { id: "orders", label: "Pedidos", icon: ShoppingBag },
  { id: "pos", label: "PDV", icon: Monitor },
  { id: "products", label: "Catálogo", icon: Package },
  { id: "stock", label: "Estoque", icon: Boxes },
  { id: "finance", label: "Financeiro", icon: WalletCards },
  { id: "pos_report", label: "Relatórios", icon: Receipt },
  { id: "nex", label: "Nex IA", icon: Bot },
  { id: "store", label: "Configurações", icon: Store },
];


function MetricCard({ icon: Icon, label, value, helper, color = "cyan" }) {
  const colors = {
    cyan: "from-cyan-400/20 to-cyan-400/5 text-cyan-300 border-cyan-400/20",
    pink: "from-fuchsia-400/20 to-fuchsia-400/5 text-fuchsia-300 border-fuchsia-400/20",
    violet: "from-violet-400/20 to-violet-400/5 text-violet-300 border-violet-400/20",
    green: "from-emerald-400/20 to-emerald-400/5 text-emerald-300 border-emerald-400/20",
    rose: "from-rose-400/20 to-rose-400/5 text-rose-300 border-rose-400/20",
  };
  const valueColors = {
    cyan: "text-cyan-100",
    pink: "text-fuchsia-100",
    violet: "text-violet-100",
    green: "text-emerald-300",
    rose: "text-rose-300",
  };
  return (
    <div className="min-w-0 rounded-2xl border border-white/8 bg-white/[0.035] p-4 shadow-2xl shadow-black/10 sm:p-5">
      <div className={`mb-3 inline-flex rounded-xl border bg-gradient-to-br p-2.5 sm:mb-5 ${colors[color]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-sm leading-snug text-slate-400 [text-wrap:balance]">{label}</p>
      <p className={`mt-1 break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl ${valueColors[color] || "text-white"}`}>{value}</p>
      <p className="mt-2 text-xs leading-relaxed text-slate-500 [text-wrap:pretty]">{helper}</p>
    </div>
  );
}

function Loading() {
  return <LoadingState label="Carregando dados do Faturê..." />;
}

function Empty({ title, detail }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
      <Database className="mb-3 h-8 w-8 text-slate-600" />
      <p className="font-semibold leading-snug text-slate-200 [text-wrap:balance]">{title}</p>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-500 [text-wrap:pretty]">{detail}</p>
    </div>
  );
}

function DateRangeFields({ period, start, end, onStart, onEnd }) {
  if (period !== "custom") return null;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2.5 md:max-w-xl">
      <label className="min-w-0">
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-500">Data inicial</span>
        <input type="date" value={start} onChange={(event) => onStart(event.target.value)} className="w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40" />
      </label>
      <label className="min-w-0">
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-500">Data final</span>
        <input type="date" value={end} onChange={(event) => onEnd(event.target.value)} className="w-full min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400/40" />
      </label>
    </div>
  );
}


export default function Dashboard(){
  const defaultDate=dayKey(new Date());
  const [section,setSection]=useState("overview");
  const [financialPeriod,setFinancialPeriod]=useState("today");
  const [financialStart,setFinancialStart]=useState(defaultDate);
  const [financialEnd,setFinancialEnd]=useState(defaultDate);
  const [payablesOpen,setPayablesOpen]=useState(false);
  const [payableFormOpen,setPayableFormOpen]=useState(false);
  const [payableUpdatingIds,setPayableUpdatingIds]=useState(()=>new Set());
  const [payableRefundTarget,setPayableRefundTarget]=useState(null);
  const [payableDeleteTarget,setPayableDeleteTarget]=useState(null);
  const [payableEditingId,setPayableEditingId]=useState(null);
  const [payableEditForm,setPayableEditForm]=useState(null);
  const [payableForm,setPayableForm]=useState({description:"",category:"Despesa fixa",supplier:"",amount:"",due_date:defaultDate,recurrence:"monthly",notes:""});
  const [selectedReceipt,setSelectedReceipt]=useState(null);
  const [activeOrganization,setActiveOrganization]=useState("");
  const navWarmTimer=useRef(null);
  const posExitGuardRef=useRef(null);
  const canLeavePos=()=>section!=="pos"||!posExitGuardRef.current||posExitGuardRef.current();
  const {logout,user:authenticatedUser}=useAuth();
  const accessQuery = useQuery({
    queryKey: ["delivery-access", authenticatedUser?.id, authenticatedUser?.organization_id],
    enabled: Boolean(authenticatedUser?.id),
    queryFn: async () => {
      // AuthProvider already verified this user and their tenant membership.
      // Avoid another auth.me request during every app entry.
      const tenants = await base44.entities.Tenant.list("name", 100);
      return { user: authenticatedUser, tenants: Array.isArray(tenants) ? tenants : [] };
    },
    staleTime: 900000,
    gcTime: 3600000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const currentUser = authenticatedUser || accessQuery.data?.user;
  const availableTenants = accessQuery.data?.tenants || [];
  const selectedOrganization = currentUser?.role === "admin" ? (activeOrganization || currentUser?.organization_id || availableTenants[0]?.organization_id || "") : (currentUser?.organization_id || "");
  const storeProfileQuery=useQuery({
    queryKey:["store-profile",selectedOrganization],enabled:Boolean(selectedOrganization),
    queryFn:async()=>{
      const result=await base44.entities.StoreProfile.filter({organization_id:selectedOrganization},{limit:2});
      return (Array.isArray(result)?result:result?.items||[])[0]||null;
    },staleTime:60000
  });
  const vertical=storeProfileQuery.data?.business_vertical||"food";
  // New merchant tenants complete their business type and profile before
  // operating pages that require an existing store. Legacy stores are kept.
  useEffect(()=>{
    if(!selectedOrganization||storeProfileQuery.isLoading||storeProfileQuery.isError)return;
    if(!storeProfileQuery.data&&section!=="store"&&section!=="pos")setSection("store");
  },[selectedOrganization,storeProfileQuery.isLoading,storeProfileQuery.isError,storeProfileQuery.data,section]);
  const planAccess=useQuery({
    queryKey:["fature-plan-access",selectedOrganization,currentUser?.email],enabled:Boolean(selectedOrganization&&currentUser?.email),
    queryFn:async()=>{
      const res=await base44.functions.invoke("manageFaturePlan",{action:"access",organization_id:selectedOrganization});
      if(res.data?.ok!==true)throw Error("Acesso ao plano não confirmado.");
      return res.data;
    },staleTime:15000,refetchInterval:30000,refetchOnWindowFocus:true,retry:false,
  });
  const agentActive=planAccess.isSuccess&&!planAccess.isError&&planAccess.data?.agent_active===true;
  const navItems=useMemo(()=>{
    const allowed=nav.filter(item=>item.id!=="nex"||agentActive);
    if(vertical==="services"){
      return [
       {id:"overview",label:"Visão geral",icon:LayoutDashboard},
       {id:"appointments",label:"Agendamentos",icon:CalendarDays},
       {id:"products",label:"Catálogo",icon:Package},
       ...allowed.filter(x=>["finance","nex","store"].includes(x.id)),
      ];
    }
    return allowed;
  },[vertical,agentActive]);

  useEffect(()=>{if(!navItems.some(item=>item.id===section)&&canLeavePos())setSection("overview");},[navItems,section]);
  const dataKey=sectionDataKey(selectedOrganization,section);
  const dataQuery=useQuery({
    queryKey:dataKey,enabled:!!selectedOrganization&&needsCoreData(section)&&!accessQuery.isLoading&&Boolean(currentUser?.id),
    queryFn:()=>loadNativeData(base44.entities,selectedOrganization,section==="finance"),
    staleTime:30000,gcTime:900000,retry:1,refetchOnMount:"always",refetchOnReconnect:true,
  });
  const data=dataQuery.data||EMPTY_DATA;
  const periodReceipts=useMemo(()=>data.receipts.filter(row=>matchesProductPeriod(row.order.paidAt,financialPeriod,financialStart,financialEnd)),[data.receipts,financialPeriod,financialStart,financialEnd]);
  const summary=useMemo(()=>summarizeReceipts(periodReceipts),[periodReceipts]);
  const payableRows=useMemo(()=>data.payables.filter(row=>row.status!=="cancelled"&&matchesProductPeriod(row.status==="paid"?row.paid_at:row.due_date,financialPeriod,financialStart,financialEnd)),[data.payables,financialPeriod,financialStart,financialEnd]);
  const paidPayableRows=payableRows.filter(row=>row.status==="paid");
  const pendingPayableRows=payableRows.filter(row=>row.status==="pending");
  const paidPayableTotal=paidPayableRows.reduce((sum,row)=>sum+moneyCents(row.amount),0)/100;
  const pendingPayableTotal=pendingPayableRows.reduce((sum,row)=>sum+moneyCents(row.amount),0)/100;
  useEffect(()=>{
    if(!selectedOrganization||!needsCoreData(section))return;
    let timer;
    const invalidate=()=>{clearTimeout(timer);timer=setTimeout(()=>queryClientInstance.invalidateQueries({queryKey:["flowcontrol-data",selectedOrganization],refetchType:"active"}),350);};
    const off=activeSubscriptions(section).map(name=>base44.entities[name].subscribe(event=>{if(!event?.data?.organization_id||event.data.organization_id===selectedOrganization)invalidate();}));
    const resume=()=>{if(document.visibilityState==="visible")invalidate();};
    document.addEventListener("visibilitychange",resume);
    return()=>{clearTimeout(timer);off.forEach(unsub=>unsub?.());document.removeEventListener("visibilitychange",resume);};
  },[selectedOrganization,section]);
  useEffect(()=>()=>window.clearTimeout(navWarmTimer.current),[]);
  const changeOrganization=id=>{
    if(currentUser?.role!=="admin"||id===selectedOrganization||!canLeavePos())return;
    window.clearTimeout(navWarmTimer.current);
    setSelectedReceipt(null);setPayableEditingId(null);setPayableEditForm(null);setPayableDeleteTarget(null);setPayableRefundTarget(null);setPayableFormOpen(false);
    setPayableForm({description:"",category:"Despesa fixa",supplier:"",amount:"",due_date:defaultDate,recurrence:"monthly",notes:""});
    setActiveOrganization(id);
  };
  const savePayable = async (event) => {
    event.preventDefault();
    const amount = Number(String(payableForm.amount).replace(",", "."));
    if (currentUser?.role!=="admin" || !selectedOrganization || !payableForm.description.trim() || !Number.isFinite(amount) || amount <= 0 || !payableForm.due_date) {
      toast.error("Preencha descrição, valor e vencimento.");
      return;
    }
    const month = payableForm.due_date.slice(0, 7);
    const seriesKey = payableForm.recurrence === "monthly" ? `${selectedOrganization}-${Date.now()}` : "";
    await base44.entities.Payable.create({
      organization_id: selectedOrganization,
      store_id: Number((currentUser?.organization_id === selectedOrganization ? currentUser?.store_id : availableTenants.find(tenant=>tenant.organization_id===selectedOrganization)?.store_id) || 0) || undefined,
      description: payableForm.description.trim(), category: payableForm.category || "Despesa",
      supplier: payableForm.supplier.trim(), amount, due_date: payableForm.due_date,
      competence_month: month, recurrence: payableForm.recurrence,
      recurrence_day: Number(payableForm.due_date.slice(8, 10)), status: "pending",
      notes: payableForm.notes.trim(), series_key: seriesKey,
      occurrence_key: seriesKey ? `${seriesKey}:${month}` : "", created_by_email: currentUser?.email || "",
    });
    setPayableForm({ description: "", category: "Despesa fixa", supplier: "", amount: "", due_date: defaultDate, recurrence: "monthly", notes: "" });
    setPayableFormOpen(false);
    queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    toast.success("Conta a pagar registrada.");
  };

  const togglePayablePaid = async (row, forceRefund = false) => {
    if (currentUser?.role!=="admin" || row.organization_id!==selectedOrganization || payableUpdatingIds.has(row.id)) return;
    const paid = row.status === "paid";
    if (paid && !forceRefund) {
      setPayableRefundTarget(row);
      return;
    }
    const nextStatus = paid ? "pending" : "paid";
    const nextPaidAt = paid ? null : new Date().toISOString();
    const previousData = queryClientInstance.getQueryData(dataKey);

    setPayableUpdatingIds((current) => new Set(current).add(row.id));
    queryClientInstance.setQueryData(dataKey, (/** @type {any} */ current) => {
      if (!current?.payables) return current;
      return {
        ...current,
        payables: current.payables.map((item) => item.id === row.id ? { ...item, status: nextStatus, paid_at: nextPaidAt } : item),
      };
    });

    try {
      await base44.entities.Payable.update(row.id, { status: nextStatus, paid_at: nextPaidAt });
      toast.success(nextStatus === "paid" ? "Conta marcada como paga." : "Pagamento estornado. A conta voltou para pendente.");
      queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    } catch (error) {
      if (previousData) queryClientInstance.setQueryData(dataKey, previousData);
      toast.error("Não foi possível atualizar essa conta.");
      console.error("payable_status_update_failed", error);
    } finally {
      setPayableUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
    }
  };

  const startPayableEdit = (row) => {
    if(currentUser?.role!=="admin" || row.organization_id!==selectedOrganization)return;
    if (row.status === "paid") {
      setPayableRefundTarget(row);
      return;
    }
    setPayableEditingId(row.id);
    setPayableEditForm({
      description: row.description || "",
      category: row.category || "Despesa fixa",
      supplier: row.supplier || "",
      amount: String(row.amount ?? ""),
      due_date: row.due_date || defaultDate,
      recurrence: row.recurrence || "once",
      amount_mode: row.amount_mode || "fixed",
      notes: row.notes || "",
    });
  };

  const deletePayableOccurrence = async (row) => {
    if(currentUser?.role!=="admin" || row.organization_id!==selectedOrganization)return;
    if (row.status === "paid") {
      toast.info("Estorne o pagamento antes de excluir este lançamento.");
      return;
    }
    const previousData = queryClientInstance.getQueryData(dataKey);
    queryClientInstance.setQueryData(dataKey, (/** @type {any} */ current) => !current?.payables ? current : ({ ...current, payables: current.payables.map((item) => item.id === row.id ? { ...item, status: "cancelled" } : item) }));
    try {
      await base44.entities.Payable.update(row.id, { status: "cancelled", notes: `${row.notes || ""}${row.notes ? "\n" : ""}Lançamento excluído manualmente em ${new Date().toISOString()}` });
      setPayableDeleteTarget(null);
      setPayableEditingId(null);
      setPayableEditForm(null);
      toast.success("Lançamento excluído.");
      queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    } catch (error) {
      if (previousData) queryClientInstance.setQueryData(dataKey, previousData);
      toast.error("Não foi possível excluir o lançamento.");
      console.error("payable_delete_failed", error);
    }
  };

  const savePayableEdit = async (row) => {
    if (currentUser?.role!=="admin" || row.organization_id!==selectedOrganization || !payableEditForm) return;
    const amount = Number(String(payableEditForm.amount).replace(",", "."));
    if (!payableEditForm.description.trim() || !Number.isFinite(amount) || amount <= 0 || !payableEditForm.due_date) {
      toast.error("Preencha descrição, valor e vencimento.");
      return;
    }
    const recurrenceDay = Number(payableEditForm.due_date.slice(8, 10));
    const patch = {
      description: payableEditForm.description.trim(),
      category: payableEditForm.category,
      supplier: payableEditForm.supplier.trim(),
      amount,
      due_date: payableEditForm.due_date,
      competence_month: payableEditForm.due_date.slice(0, 7),
      recurrence: payableEditForm.recurrence,
      recurrence_day: recurrenceDay,
      amount_mode: payableEditForm.amount_mode,
      notes: payableEditForm.notes.trim(),
    };
    const previousData = queryClientInstance.getQueryData(dataKey);
    queryClientInstance.setQueryData(dataKey, (/** @type {any} */ current) => !current?.payables ? current : ({ ...current, payables: current.payables.map((item) => item.id === row.id ? { ...item, ...patch } : item) }));
    try {
      await base44.entities.Payable.update(row.id, patch);
      setPayableEditingId(null);
      setPayableEditForm(null);
      toast.success("Despesa atualizada.");
      queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
    } catch (error) {
      if (previousData) queryClientInstance.setQueryData(dataKey, previousData);
      toast.error("Não foi possível salvar a despesa.");
      console.error("payable_edit_failed", error);
    }
  };

  useEffect(() => {
    if (currentUser?.role!=="admin" || section !== "finance" || !dataQuery.isSuccess || !selectedOrganization || !data.payables?.length) return;
    const currentMonth = defaultDate.slice(0, 7);
    const recurring = new Map();
    data.payables.filter((row) => row.recurrence === "monthly" && row.series_key).forEach((row) => {
      if (!recurring.has(row.series_key) || String(row.due_date) > String(recurring.get(row.series_key).due_date)) recurring.set(row.series_key, row);
    });
    const missing = [...recurring.values()].filter((row) => !data.payables.some((item) => item.occurrence_key === `${row.series_key}:${currentMonth}`));
    if (!missing.length) return;
    Promise.all(missing.map((row) => {
      const day = Math.min(Number(row.recurrence_day || 1), new Date(Number(currentMonth.slice(0, 4)), Number(currentMonth.slice(5, 7)), 0).getDate());
      const due = `${currentMonth}-${String(day).padStart(2, "0")}`;
      return base44.entities.Payable.create({ ...Object.fromEntries(Object.entries(row).filter(([key]) => !["id","created_date","updated_date","created_by_id","is_sample","paid_at"].includes(key))), due_date: due, competence_month: currentMonth, occurrence_key: `${row.series_key}:${currentMonth}`, status: "pending" });
    })).then(() => queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] })).catch((error) => console.warn("Não foi possível gerar recorrência mensal", error));
  }, [section, dataQuery.isSuccess, selectedOrganization, data.payables, defaultDate, currentUser?.role]);


  const periodControls=<><select aria-label="Período dos recebimentos" value={financialPeriod} onChange={e=>setFinancialPeriod(e.target.value)} className="rounded-xl border border-white/10 bg-[#151922] px-3 py-2 text-sm">{productPeriodOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select><DateRangeFields period={financialPeriod} start={financialStart} end={financialEnd} onStart={setFinancialStart} onEnd={setFinancialEnd}/></>;
  const renderOverview=()=>{
    const own=summarizeReceipts(periodReceipts.filter(row=>row.order.source==="native"));
    const pos=summarizeReceipts(periodReceipts.filter(row=>row.order.source==="pos"));
    return <section className="space-y-4"><div><h2 className="text-2xl font-bold text-white">Visão geral</h2><p className="mt-1 text-sm text-slate-400">Recebimentos confirmados da sua operação.</p></div>{periodControls}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><MetricCard icon={CircleDollarSign} label="Total recebido" value={money.format(summary.total)} color="green"/><MetricCard icon={ShoppingBag} label="Vendas pagas" value={summary.count}/><MetricCard icon={WalletCards} label="Ticket médio recebido" value={money.format(summary.average)} color="violet"/><MetricCard icon={Monitor} label="Recebido no PDV" value={money.format(pos.total)}/></div>
      <section className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><h3 className="font-semibold text-white">Recebimentos por origem</h3><div className="mt-3 divide-y divide-white/10">{[{label:"Pedidos próprios",value:own},{label:"PDV e mesas",value:pos}].map(row=><div key={row.label} className="flex items-center justify-between gap-3 py-3 text-sm"><div>{row.label}<p className="text-xs text-slate-500">{row.value.count} venda(s) paga(s)</p></div><strong>{money.format(row.value.total)}</strong></div>)}</div><p className="text-xs text-slate-500">Comandas abertas e pedidos não pagos não entram nos recebimentos.</p></section>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{navItems.filter(item=>["orders","pos","products","stock","finance"].includes(item.id)).map(item=><button key={item.id} onClick={()=>navigateFromMenu(item.id)} className="flex items-center justify-between rounded-xl border border-white/10 bg-[#151922] p-4 text-sm font-semibold"><item.icon className="h-5 w-5 text-cyan-300"/>{item.label}<ChevronRight className="h-4 w-4"/></button>)}</div>
    </section>;
  };
  const sections = {
    overview:renderOverview,
    orders: () => <OrdersWorkspace key={selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} onOpenPos={()=>navigateFromMenu("pos")}/>,
    pos: () => <PosPanel key={selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} exitGuardRef={posExitGuardRef}/>,
    pos_report: () => <PosReportPanel key={selectedOrganization} selectedOrganization={selectedOrganization}/>,
    finance: () => <FinancePanel key={selectedOrganization} canWritePayables={currentUser?.role==="admin"} {...{periodControls,periodReceipts,summary,paidPayableRows,pendingPayableRows,paidPayableTotal,pendingPayableTotal,payablesOpen,setPayablesOpen,payableFormOpen,setPayableFormOpen,payableForm,setPayableForm,savePayable,payableRows,formatInputDate,startPayableEdit,payableUpdatingIds,togglePayablePaid,MetricCard,Empty,money,safeDate}} onReceipt={setSelectedReceipt}/>,
    products: () => <ProductsPanel key={"catalog:"+selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} onOpenStock={()=>navigateFromMenu("stock")}/>,
    stock: () => <ProductsPanel key={"stock:"+selectedOrganization} selectedOrganization={selectedOrganization} currentUser={currentUser} workspace="stock"/>,
    appointments: () => <ServiceRequestsPanel organizationId={selectedOrganization} currentUser={currentUser} key={selectedOrganization}/>,
    store: () => <SettingsErrorBoundary key={selectedOrganization}><StorePanel selectedOrganization={selectedOrganization} currentUser={currentUser} agentActive={agentActive}/></SettingsErrorBoundary>,
    nex: () => agentActive ? <SettingsErrorBoundary key={"nex:"+selectedOrganization}><NexPanel organizationId={selectedOrganization} currentUser={currentUser}/></SettingsErrorBoundary> : null,
  };
  const warmOnNavigationIntent=id=>{
    window.clearTimeout(navWarmTimer.current);
    if(!selectedOrganization||section===id)return;
    navWarmTimer.current=window.setTimeout(()=>{
      const hints={organizationId:selectedOrganization,ready:true,visible:document.visibilityState!=="hidden",...getClientNetworkHints(navigator)};
      if(!shouldWarmSection(hints))return;
      void sectionModules[id]?.().catch(()=>null);
      if(needsCoreData(id))void prefetchSectionData({queryClient:queryClientInstance,load:()=>loadNativeData(base44.entities,selectedOrganization,id==="finance"),section:id,...hints});
    },260);
  };
  const navigateFromMenu=id=>{
    if(!navItems.some(item=>item.id===id))return;
    if (id !== section && !canLeavePos()) return;
    window.clearTimeout(navWarmTimer.current);
    const toggle=document.getElementById("next-delivery-mobile-menu");
    if(toggle instanceof HTMLInputElement)toggle.checked=false;
    if(section===id)return;
    setSelectedReceipt(null);setPayableEditingId(null);setPayableEditForm(null);setPayableDeleteTarget(null);setPayableRefundTarget(null);
    window.requestAnimationFrame(()=>setSection(id));
  };
  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-black text-slate-200">
      <input id="next-delivery-mobile-menu" type="checkbox" className="peer sr-only" tabIndex={-1} aria-hidden="true" />
      <aside className="nd-safe-top nd-mobile-safe-bottom fixed inset-y-0 left-0 z-40 w-[min(86vw,18rem)] -translate-x-full border-r border-white/8 bg-black p-4 transition-transform duration-100 ease-out will-change-transform peer-checked:translate-x-0 sm:p-5 lg:w-72 lg:translate-x-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-300 to-fuchsia-400 font-black text-slate-950">F</div><div><p className="font-bold tracking-tight text-white">Faturê</p><p className="text-xs text-slate-500">Gestão comercial</p></div></div>
          <label htmlFor="next-delivery-mobile-menu" aria-label="Fechar menu" className="flex h-11 w-11 touch-manipulation cursor-pointer items-center justify-center rounded-lg lg:hidden"><X className="h-5 w-5" /></label>
        </div>
        <nav className="mt-4 max-h-[calc(100dvh-14rem)] space-y-1 overflow-y-auto sm:mt-6 sm:space-y-1.5">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} onMouseEnter={() => warmOnNavigationIntent(id)} onMouseLeave={() => window.clearTimeout(navWarmTimer.current)} onFocus={() => warmOnNavigationIntent(id)} onClick={() => navigateFromMenu(id)} className={`flex w-full touch-manipulation items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition-colors duration-75 ${section === id ? "bg-white/8 text-white" : "text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"}`}>
              <Icon className={`h-4.5 w-4.5 ${section === id ? "text-cyan-300" : ""}`} />{label}
            </button>
          ))}
        </nav>
        <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-4 right-4 space-y-2 sm:left-5 sm:right-5">
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
            <div className="flex items-center gap-2 text-xs"><span className={`h-2 w-2 rounded-full ${storeProfileQuery.data ? "bg-emerald-300" : "bg-amber-300"}`} /><span className="text-slate-400">{storeProfileQuery.data ? "Operação própria" : "Configure sua empresa"}</span></div>
            {currentUser?.email && <p className="mt-2 truncate text-[11px] text-slate-600">{currentUser.email}</p>}
          </div>
          <button onClick={() => { if(canLeavePos()) logout(true); }} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-rose-400/20 hover:bg-rose-400/10 hover:text-rose-200">
            <LogOut className="h-4 w-4" /> Sair da conta
          </button>
        </div>
      </aside>

      <label htmlFor="next-delivery-mobile-menu" aria-label="Fechar menu" className="fixed inset-0 z-30 hidden cursor-pointer touch-manipulation bg-black/60 peer-checked:block lg:hidden" />
      <main className="relative min-w-0 max-w-full lg:ml-72">
        <header className="nd-safe-top sticky top-0 z-20 border-b border-white/8 bg-black/95 px-3 pb-2.5 sm:px-5 sm:py-3 lg:px-6">
          <div className="mx-auto flex max-w-[1500px] min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <label htmlFor="next-delivery-mobile-menu" aria-label="Abrir menu" className="flex h-11 w-11 shrink-0 touch-manipulation cursor-pointer items-center justify-center rounded-lg hover:bg-white/5 lg:hidden"><Menu className="h-5 w-5" /></label>
              <div className="min-w-0"><h1 className="truncate text-base font-bold leading-tight text-white sm:text-lg">{navItems.find((item) => item.id === section)?.label||"Faturê"}</h1><p className="hidden text-xs text-slate-500 sm:block">{section === "orders" ? "Pedidos próprios e PDV" : "Gestão do seu estabelecimento"}</p></div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <QuickNavSearch items={navItems} currentSection={section} onNavigate={navigateFromMenu} userKey={`${selectedOrganization}:${currentUser?.email || "account"}`} />
              {currentUser?.role === "admin" && availableTenants.length > 0 && <select aria-label="Empresa em suporte" value={selectedOrganization} onChange={(event) => changeOrganization(event.target.value)} className="hidden max-w-[150px] rounded-xl border border-fuchsia-400/20 bg-black px-2.5 py-2 text-xs font-semibold text-fuchsia-200 outline-none sm:block sm:max-w-[220px]">
                {availableTenants.map((tenant) => <option key={tenant.organization_id} value={tenant.organization_id}>{tenant.name}</option>)}
              </select>}
              <button onClick={() => {
                if (needsCoreData(section)) void dataQuery.refetch();
                 else void queryClientInstance.invalidateQueries({predicate:query=>query.isActive()&&query.queryKey?.[1]===selectedOrganization});
               }} disabled={dataQuery.isFetching} aria-label="Atualizar dados" className="flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] text-xs font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50 sm:h-auto sm:w-auto sm:px-3 sm:py-2">
                <RefreshCw className={`h-3.5 w-3.5 ${(dataQuery.isFetching) ? "animate-spin" : ""}`} /><span className="hidden sm:inline">{(dataQuery.isFetching) ? "Sincronizando" : "Atualizar"}</span>
              </button>
            </div>
            {currentUser?.role === "admin" && availableTenants.length > 0 && <div className="w-full sm:hidden">
              <select aria-label="Empresa em suporte (celular)" value={selectedOrganization} onChange={(event) => changeOrganization(event.target.value)} className="h-10 w-full min-w-0 rounded-lg border border-fuchsia-400/20 bg-black px-3 text-sm font-semibold text-fuchsia-200 outline-none">
                {availableTenants.map((tenant) => <option key={tenant.organization_id} value={tenant.organization_id}>{tenant.name}</option>)}
              </select>
            </div>}
          </div>
        </header>
        <div className="nd-page mx-auto max-w-[1500px] p-3 sm:p-5 lg:p-6">
          <AppLoadBoundary key={section}>
          <Suspense fallback={<Loading />}>
            {!selectedOrganization ? (accessQuery.isLoading ? <Loading /> : <Empty title="Nenhuma empresa disponível" detail="Confira o acesso da sua conta." />) : needsCoreData(section) && (dataQuery.isLoading || !dataQuery.data && dataQuery.isFetching) ? <Loading /> : needsCoreData(section) && dataQuery.isError ? <Empty title="Não foi possível confirmar os valores" detail="Nenhum total incompleto é exibido. Atualize a consulta e confira os registros e permissões." /> : sections[section]?.()}
          </Suspense>
          </AppLoadBoundary>
        </div>
        <footer className="nd-mobile-safe-bottom mx-auto max-w-[1500px] px-3 sm:px-5 sm:pb-8 lg:px-6">
          <div className="flex flex-col gap-3 border-t border-white/8 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <div><span className="font-semibold text-slate-300">Um produto Next</span></div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <a href="https://instagram.com/nextflowss" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition hover:text-fuchsia-300"><Instagram className="h-3.5 w-3.5" />@nextflowss</a>
              <a href="https://wa.me/5598991733625" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition hover:text-emerald-300"><MessageCircle className="h-3.5 w-3.5" />WhatsApp (98) 99173-3625</a>
            </div>
          </div>
        </footer>
      </main>

      {payableEditingId && payableEditForm && (() => { const row = data.payables.find((item) => item.id === payableEditingId); if (!row) return null; return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => { setPayableEditingId(null); setPayableEditForm(null); }}><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Conta a pagar</p><h3 className="mt-1 text-lg font-bold text-white">Editar despesa</h3></div><button onClick={() => { setPayableEditingId(null); setPayableEditForm(null); }} className="rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2"><input value={payableEditForm.description} onChange={(e) => setPayableEditForm((v) => ({ ...v, description: e.target.value }))} placeholder="Nome da despesa" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><input value={payableEditForm.supplier} onChange={(e) => setPayableEditForm((v) => ({ ...v, supplier: e.target.value }))} placeholder="Fornecedor (opcional)" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><input inputMode="decimal" value={payableEditForm.amount} onChange={(e) => setPayableEditForm((v) => ({ ...v, amount: e.target.value }))} placeholder="Valor (R$)" className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><input type="date" value={payableEditForm.due_date} onChange={(e) => setPayableEditForm((v) => ({ ...v, due_date: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none" /><select value={payableEditForm.category} onChange={(e) => setPayableEditForm((v) => ({ ...v, category: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none"><option>Despesa fixa</option><option>Fornecedor</option><option>Aluguel</option><option>Energia</option><option>Internet</option><option>Folha / pessoal</option><option>Marketing</option><option>Impostos</option><option>Equipamentos</option><option>Outros</option></select><select value={payableEditForm.recurrence} onChange={(e) => setPayableEditForm((v) => ({ ...v, recurrence: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none"><option value="monthly">Recorrente todo mês</option><option value="once">Conta única</option></select><select value={payableEditForm.amount_mode} onChange={(e) => setPayableEditForm((v) => ({ ...v, amount_mode: e.target.value }))} className="rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none"><option value="fixed">Valor fixo</option><option value="variable">Valor variável por mês</option></select><textarea value={payableEditForm.notes} onChange={(e) => setPayableEditForm((v) => ({ ...v, notes: e.target.value }))} placeholder="Observação (opcional)" className="min-h-24 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-base text-white outline-none sm:col-span-2" /></div><div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={() => savePayableEdit(row)} className="rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black">Salvar alterações</button><button type="button" onClick={() => setPayableDeleteTarget(row)} className="rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-2.5 text-sm font-bold text-rose-200">Excluir lançamento</button><button type="button" onClick={() => { setPayableEditingId(null); setPayableEditForm(null); }} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button></div></div></div>; })()}

      {payableDeleteTarget && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4" onClick={() => setPayableDeleteTarget(null)}><div className="w-full max-w-sm rounded-2xl border border-rose-400/20 bg-[#0a0a0a] p-5" onClick={(e) => e.stopPropagation()}><h3 className="text-lg font-bold text-white">Excluir lançamento?</h3><p className="mt-2 text-sm leading-6 text-slate-400">O lançamento <strong className="text-white">{payableDeleteTarget.description}</strong> deixará de entrar nos cálculos. Esta ação não marca a conta como paga.</p><div className="mt-5 grid grid-cols-2 gap-2"><button onClick={() => setPayableDeleteTarget(null)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button><button onClick={() => deletePayableOccurrence(payableDeleteTarget)} className="rounded-xl bg-rose-400 px-4 py-2.5 text-sm font-bold text-black">Excluir</button></div></div></div>}

      {payableRefundTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={() => setPayableRefundTarget(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0a0a0a] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/10 text-amber-200"><RefreshCw className="h-5 w-5" /></div>
            <h3 className="mt-4 text-lg font-bold text-white">Estornar pagamento?</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">A despesa <strong className="text-slate-200">{payableRefundTarget.description}</strong> voltará para pendente. Depois disso você poderá editar o valor ou outros dados e marcar como paga novamente.</p>
            <div className="mt-5 grid grid-cols-2 gap-2"><button type="button" onClick={() => setPayableRefundTarget(null)} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-300">Cancelar</button><button type="button" onClick={async () => { const row = payableRefundTarget; setPayableRefundTarget(null); await togglePayablePaid(row, true); }} className="rounded-xl border border-amber-300/30 bg-amber-300/15 px-4 py-2.5 text-sm font-bold text-amber-100">Sim, estornar</button></div>
          </div>
        </div>
      )}


      {selectedReceipt&&<div role="dialog" aria-modal="true" aria-label="Detalhes do recebimento" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedReceipt(null);}}><div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#151922] p-5"><div className="flex justify-between gap-3"><h2 className="text-lg font-bold">Venda #{selectedReceipt.displayId}</h2><button aria-label="Fechar" onClick={()=>setSelectedReceipt(null)} className="p-2"><X className="h-5 w-5"/></button></div><p className="mt-2 text-sm">{selectedReceipt.customer||"Cliente não informado"}</p><p className="text-xs text-slate-400">{safeDate(selectedReceipt.paidAt)} · Pagamento confirmado</p><div className="my-4 max-h-[45vh] overflow-y-auto divide-y divide-white/10">{selectedReceipt.items.map((item,i)=><p key={i} className="py-2 text-sm">{item.quantity}× {item.name||"Produto"}</p>)}</div><div className="flex justify-between"><span>Total recebido</span><strong className="text-emerald-300">{money.format(selectedReceipt.totalCents/100)}</strong></div></div></div>}
    </div>
  );
}

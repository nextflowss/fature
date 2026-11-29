import { useState, useEffect, lazy, Suspense } from "react";
import { Store, Save, Globe, Clock, Truck, MapPin } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import OnlineChannelControl from "./store/OnlineChannelControl";
import StorefrontDesignPanel from "./store/StorefrontDesignPanel";
import TenantUsersPanel from "./users/TenantUsersPanel";
import DeliveryZonesPanel from "./store/DeliveryZonesPanel";
import GeneralSettingsFlagsPanel from "./store/GeneralSettingsFlagsPanel";
import BusinessHoursPanel from "./store/BusinessHoursPanel";
import ServiceRequestsPanel from "./store/ServiceRequestsPanel";
import {BUSINESS_LABELS,recommendedChannels,businessVertical} from "./store/businessModel.mjs";
import {useTenantPermissions} from "./users/useTenantPermissions.js";
import { validPublicSlug } from "./store/availabilityModel.mjs";

const IntegrationsWorkspace=lazy(()=>import("./IntegrationsWorkspace"));
const BillingPanel=lazy(()=>import("./billing/BillingPanel"));
export default function StorePanel({ selectedOrganization, currentUser, agentActive=false }) {
    const queryClient = useQueryClient();
    const {permissions}=useTenantPermissions(selectedOrganization,currentUser);
    const canEdit=permissions.can_edit_store===true;
    const [form, setForm] = useState(null);
    const [activeTab,setActiveTab]=useState("general");

    const { data: profile } = useQuery({
      queryKey: ["store-profile", selectedOrganization],
      queryFn: async () => {
        const res = await base44.entities.StoreProfile.filter({ organization_id: selectedOrganization }, { limit: 1 });
        return Array.isArray(res) ? res[0] || null : res.items?.[0] || null;
      },
      enabled: !!selectedOrganization,
      staleTime: 60000,
    });

    useEffect(() => {
      if (profile) {
        setForm({
          id: profile.id || null,
          slug: profile.public_slug || profile.slug || "",
          display_name: profile.display_name || "",
          phone: profile.phone || "",
          whatsapp_number: profile.whatsapp_number || "",
          document: profile.document || "",
          address_street: profile.address_street || "",
          address_number: profile.address_number || "",
          address_district: profile.address_district || "",
          address_city: profile.address_city || "",
          address_postal_code: profile.address_postal_code || "",
          business_vertical: businessVertical(profile.business_vertical),
          service_booking_enabled:profile.service_booking_enabled===true,
          payment_methods: Array.isArray(profile.payment_methods)?profile.payment_methods:[],
          is_open: profile.is_open ?? true,
          accept_delivery: profile.accept_delivery ?? true,
          accept_pickup: profile.accept_pickup ?? true,
          accept_dine_in: profile.accept_dine_in ?? false,
          min_order_value: profile.min_order_value || 0,
          delivery_fee_default: profile.delivery_fee_default ?? "",
          estimated_delivery_time: profile.estimated_delivery_time || "",
          primary_color: profile.primary_color || "#0ea5e9",
        });
      } else if (form === null) {
        setForm({
          slug: "", display_name: "", phone: "", whatsapp_number: "", document: "",
          business_vertical:"",service_booking_enabled:false,payment_methods:[],
          address_street: "", address_number: "", address_district: "", address_city: "", address_postal_code: "",
          is_open: true, accept_delivery: true, accept_pickup: true, accept_dine_in: false,
          min_order_value: 0, delivery_fee_default: "", estimated_delivery_time: "", primary_color: "#0ea5e9",
        });
      }
    }, [profile]);

    const save = useMutation({
      mutationFn: async (/** @type {any} */ data) => {
        if(!canEdit)throw new Error("Apenas o proprietário ou administrador pode editar a loja.");
        const { id, slug, ...rest } = data;
        const shortName=slugify(slug);
        if(!validPublicSlug(shortName))throw new Error("Use um link válido para o catálogo.");
        if(!BUSINESS_LABELS[data.business_vertical])throw new Error("Escolha o tipo de negócio.");
        const response=await base44.functions.invoke("manageStoreDetails",{
          organization_id:selectedOrganization,expected_updated_date:profile?.updated_date||"",
          data:{...rest,public_slug:shortName}
        });
        if(response.data?.ok!==true)throw new Error(response.data?.error||"A loja não confirmou a alteração.");
        return response.data;
      },
      onSuccess: () => { toast.success("Configurações salvas"); queryClient.invalidateQueries({ queryKey: ["store-profile",selectedOrganization] }); },
      onError: (e) => toast.error("Erro ao salvar: " + e.message),
    });

    if (!form) return <div className="text-center py-8 text-slate-500 text-sm">Carregando...</div>;

    const slugify = (text) => text.toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

    return (
      <div className="nd-page space-y-3 sm:space-y-5">
        <nav aria-label="Seções das configurações" className="nd-tabs">
          {[["general","Gerais"],["users","Usuários"],["fees","Taxas de entrega"],["design","Design do cardápio"],["availability","Funcionamento"],["integrations","Integrações"],["billing","Plano e mensalidade"],...(businessVertical(profile?.business_vertical)==="services"?[["appointments","Agendamentos"]]:[])].map(([key,label])=><button type="button" key={key} aria-pressed={activeTab===key} onClick={()=>setActiveTab(key)} className={"nd-tab "+(activeTab===key?"nd-tab--active":"")}>{label}</button>)}
        </nav>
        {activeTab==="general"&&<>
        <div id="dados-loja" className="min-w-0 rounded-xl border border-white/8 bg-white/[0.035] p-3 sm:rounded-2xl sm:p-5">
          <div className="flex items-center gap-2 mb-4">
            <Store className="h-5 w-5 text-cyan-300" />
            <h2 className="font-semibold text-white">Dados da loja</h2>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(form); }} className="space-y-3">
            <section className="rounded-xl border border-cyan-300/15 bg-cyan-300/[0.04] p-3">
              <h3 className="text-sm font-bold text-white">{profile?"Tipo de negócio":"Primeiro passo: escolha o tipo de negócio"}</h3>
              <p className="mt-1 text-xs leading-5 text-slate-400">O Next Delivery atende alimentação, lojas de produtos e serviços. O tipo define os recursos e nomes exibidos; nenhuma informação anterior é apagada.</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {Object.entries(BUSINESS_LABELS).map(([key,label])=><button key={key} type="button" disabled={!canEdit}
                  aria-pressed={form.business_vertical===key}
                  onClick={()=>setForm(f=>({...f,...(f.business_vertical===key?{}:recommendedChannels(key)),business_vertical:key,service_booking_enabled:key==="services"}))}
                  className={"min-h-12 rounded-xl border px-2.5 py-3 text-xs font-semibold disabled:opacity-50 "+(form.business_vertical===key?"border-cyan-300/50 bg-cyan-300/10 text-cyan-100":"border-white/10 bg-black/20 text-slate-300")}>{label}</button>)}
              </div>
              {form.business_vertical&&<div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-xs text-slate-400">Sugestão: {form.business_vertical==="food"?"entrega, retirada e mesa opcional":form.business_vertical==="retail"?"entrega e retirada, sem mesas":"serviços e solicitações de agendamento"}.</p>
                <button type="button" disabled={!canEdit} onClick={()=>setForm(f=>({...f,...recommendedChannels(f.business_vertical),service_booking_enabled:f.business_vertical==="services"}))}
                  className="min-h-9 rounded-lg border border-cyan-300/20 px-3 text-xs font-semibold text-cyan-200 disabled:opacity-40">Aplicar canais sugeridos</button>
              </div>}
            </section>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1">Nome de exibição *</label>
                <input value={form.display_name} onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value, slug: f.slug || slugify(e.target.value) }))} required className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1 flex items-center gap-1"><Globe className="h-3 w-3" />Link do catálogo</label>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-500 whitespace-nowrap">/</span>
                  <input value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))} placeholder="minha-loja" className="flex-1 min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
                </div>
                {form.slug && <p className="mt-1 break-words text-[11px] leading-5 text-cyan-300/70">{form.business_vertical==="services"?"Agendamentos":"Catálogo online"}: https://nextdeliverycontrol.base44.app/{form.slug}{form.business_vertical==="food"?" · Mesa: https://nextdeliverycontrol.base44.app/"+form.slug+"/mesa":""}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Telefone</label>
                <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">WhatsApp</label>
                <input value={form.whatsapp_number} onChange={(e) => setForm((f) => ({ ...f, whatsapp_number: e.target.value }))} placeholder="98999999999" className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">CNPJ / CPF</label>
                <input value={form.document} onChange={(e) => setForm((f) => ({ ...f, document: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Cor principal</label>
                <input type="color" value={form.primary_color} onChange={(e) => setForm((f) => ({ ...f, primary_color: e.target.value }))} className="h-10 w-full rounded-xl border border-white/10 bg-black" />
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 pt-1 sm:grid-cols-2 sm:pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1"><MapPin className="inline h-3 w-3" /> Rua</label>
                <input value={form.address_street} onChange={(e) => setForm((f) => ({ ...f, address_street: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Número</label>
                <input value={form.address_number} onChange={(e) => setForm((f) => ({ ...f, address_number: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Bairro</label>
                <input value={form.address_district} onChange={(e) => setForm((f) => ({ ...f, address_district: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Cidade</label>
                <input value={form.address_city} onChange={(e) => setForm((f) => ({ ...f, address_city: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 pt-1 sm:grid-cols-2 sm:pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1"><Truck className="inline h-3 w-3" /> Taxa de entrega padrão</label>
                <input inputMode="decimal" value={form.delivery_fee_default} placeholder="A confirmar" onChange={(e) => setForm((f) => ({ ...f, delivery_fee_default: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Pedido mínimo</label>
                <input inputMode="decimal" value={form.min_order_value} onChange={(e) => setForm((f) => ({ ...f, min_order_value: Number(e.target.value) || 0 }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1"><Clock className="inline h-3 w-3" /> Tempo estimado de entrega</label>
                <input value={form.estimated_delivery_time} onChange={(e) => setForm((f) => ({ ...f, estimated_delivery_time: e.target.value }))} placeholder="30-45 min" className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
            </div>

            <section className="rounded-xl border border-white/10 bg-black/15 p-3">
              <h3 className="text-xs font-semibold text-white">Formas de pagamento aceitas</h3>
              <p className="mt-1 text-[11px] text-slate-500">Selecione apenas os métodos realmente aceitos. Sem marcação, o Nex não confirmará uma venda real.</p>
              <div className="mt-3 flex flex-wrap gap-4">
                {["PIX","Dinheiro","Cartão de débito","Cartão de crédito",...(form.payment_methods.includes("Cartão")?["Cartão"]:[])].map(method=><label key={method} className="flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" checked={form.payment_methods.includes(method)}
                    onChange={e=>setForm(f=>({...f,payment_methods:e.target.checked?[...f.payment_methods,method]:f.payment_methods.filter(m=>m!==method)}))}
                    className="accent-cyan-300"/>{method}
                </label>)}
              </div>
            </section>
            {form.business_vertical==="services"&&<label className="flex items-start gap-2 rounded-xl border border-white/10 p-3 text-xs text-slate-200">
              <input type="checkbox" checked={form.service_booking_enabled} onChange={e=>setForm(f=>({...f,service_booking_enabled:e.target.checked}))} className="accent-cyan-300"/>
              <span><strong className="block text-white">Solicitações de agendamento</strong>O cliente solicita data e horário para um serviço; a equipe confirma posteriormente.</span>
            </label>}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.is_open} onChange={(e) => setForm((f) => ({ ...f, is_open: e.target.checked }))} className="rounded border-white/20 bg-black" />Loja aberta
              </label>
              {form.business_vertical!=="services"&&<label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.accept_delivery} onChange={(e) => setForm((f) => ({ ...f, accept_delivery: e.target.checked }))} className="rounded border-white/20 bg-black" />Aceita entrega
              </label>}
              {form.business_vertical!=="services"&&<label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.accept_pickup} onChange={(e) => setForm((f) => ({ ...f, accept_pickup: e.target.checked }))} className="rounded border-white/20 bg-black" />Aceita retirada
              </label>}
              {form.business_vertical==="food"&&<label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.accept_dine_in} onChange={(e) => setForm((f) => ({ ...f, accept_dine_in: e.target.checked }))} className="rounded border-white/20 bg-black" />Mesa/Local
              </label>}
            </div>

            <button type="submit" disabled={save.isPending||!canEdit} className="flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-50">
              <Save className="h-4 w-4" />{save.isPending ? "Salvando..." : "Salvar configurações"}
            </button>
          </form>
        </div>
        <GeneralSettingsFlagsPanel organizationId={selectedOrganization} currentUser={currentUser} profile={profile}/>
        </>}
        {activeTab==="appointments"&&<ServiceRequestsPanel organizationId={selectedOrganization} currentUser={currentUser}/>}
        {activeTab==="integrations"&&<Suspense fallback={<p className="p-4 text-sm">Carregando integrações...</p>}><IntegrationsWorkspace key={selectedOrganization} organizationId={selectedOrganization} currentUser={currentUser} agentActive={agentActive}/></Suspense>}
        {activeTab==="billing"&&<Suspense fallback={<p className="p-4 text-sm">Carregando plano...</p>}><BillingPanel key={selectedOrganization} organizationId={selectedOrganization} currentUser={currentUser}/></Suspense>}
        {activeTab==="users"&&<TenantUsersPanel organizationId={selectedOrganization} currentUser={currentUser}/>}
        {activeTab==="fees"&&<DeliveryZonesPanel organizationId={selectedOrganization} currentUser={currentUser} profile={profile}/>}
        {activeTab==="design"&&<StorefrontDesignPanel organizationId={selectedOrganization} currentUser={currentUser} profile={profile}/>}
        {activeTab==="availability"&&<><OnlineChannelControl organizationId={selectedOrganization} currentUser={currentUser}/><BusinessHoursPanel organizationId={selectedOrganization} currentUser={currentUser}/></>}
      </div>
    );
}
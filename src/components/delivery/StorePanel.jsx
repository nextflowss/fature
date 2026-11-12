import { useState, useEffect } from "react";
import { Store, Save, Globe, Clock, Truck, MapPin } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import OnlineChannelControl from "./store/OnlineChannelControl";
import StorefrontDesignPanel from "./store/StorefrontDesignPanel";
import TenantUsersPanel from "./users/TenantUsersPanel";
import DeliveryZonesPanel from "./store/DeliveryZonesPanel";
import GeneralSettingsFlagsPanel from "./store/GeneralSettingsFlagsPanel";
import { validPublicSlug } from "./store/availabilityModel.mjs";

export function createStorePanel(ctx) {
  const { selectedOrganization, currentUser } = ctx;

  const StorePanel = () => {
    const queryClient = useQueryClient();
    const canEdit=currentUser?.role==="admin";
    const [form, setForm] = useState(null);
    const [activeTab,setActiveTab]=useState("general");

    const { data: profile } = useQuery({
      queryKey: ["store-profile", selectedOrganization],
      queryFn: async () => {
        const res = await base44.entities.StoreProfile.filter({ organization_id: selectedOrganization }, { limit: 1 });
        return res.items?.[0] || null;
      },
      enabled: !!selectedOrganization,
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
          is_open: profile.is_open ?? true,
          accept_delivery: profile.accept_delivery ?? true,
          accept_pickup: profile.accept_pickup ?? true,
          accept_dine_in: profile.accept_dine_in ?? false,
          min_order_value: profile.min_order_value || 0,
          delivery_fee_default: profile.delivery_fee_default || 0,
          estimated_delivery_time: profile.estimated_delivery_time || "",
          primary_color: profile.primary_color || "#0ea5e9",
        });
      } else if (form === null) {
        setForm({
          slug: "", display_name: "", phone: "", whatsapp_number: "", document: "",
          address_street: "", address_number: "", address_district: "", address_city: "", address_postal_code: "",
          is_open: true, accept_delivery: true, accept_pickup: true, accept_dine_in: false,
          min_order_value: 0, delivery_fee_default: 0, estimated_delivery_time: "", primary_color: "#0ea5e9",
        });
      }
    }, [profile]);

    const save = useMutation({
      mutationFn: async (/** @type {any} */ data) => {
        if(!canEdit)throw new Error("Somente administradores podem editar a loja.");
        const { id, slug, ...rest } = data;
        const shortName=slugify(slug);
        if(!validPublicSlug(shortName))throw new Error("Use um identificador de 3 a 60 letras, números e hífen, sem nome reservado.");
        const found=await base44.entities.StoreProfile.filter({public_slug:shortName},{limit:3});
        if((Array.isArray(found)?found:found?.items||[]).some(store=>store.id!==id))
          throw new Error("Este link já pertence a outra loja.");
        // Keep the former slug for old shared links and use public_slug only
        // for the two new customer-facing URLs.
        if(id)return base44.entities.StoreProfile.update(id,{...rest,public_slug:shortName});
        return base44.entities.StoreProfile.create({...rest,slug:shortName,public_slug:shortName,organization_id:selectedOrganization});
      },
      onSuccess: () => { toast.success("Configurações salvas"); queryClient.invalidateQueries({ queryKey: ["store-profile"] }); },
      onError: (e) => toast.error("Erro ao salvar: " + e.message),
    });

    if (!form) return <div className="text-center py-8 text-slate-500 text-sm">Carregando...</div>;

    const slugify = (text) => text.toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

    return (
      <div className="space-y-5">
        <nav aria-label="Seções das configurações" className="flex flex-wrap gap-2 rounded-xl border border-white/10 bg-[#151922] p-2 text-xs font-semibold">
          {[["general","Gerais"],["users","Usuários"],["fees","Taxas de entrega"],["design","Design do cardápio"],["availability","Funcionamento"]].map(([key,label])=><button type="button" key={key} aria-pressed={activeTab===key} onClick={()=>setActiveTab(key)} className={"min-h-10 rounded-lg px-3 text-xs font-bold transition "+(activeTab===key?"bg-cyan-300 text-black":"bg-white/5 text-slate-300 hover:bg-white/10")}>{label}</button>)}
        </nav>
        {activeTab==="general"&&<>
        <div id="dados-loja" className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-4">
            <Store className="h-5 w-5 text-cyan-300" />
            <h2 className="font-semibold text-white">Dados da loja</h2>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(form); }} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1">Nome de exibição *</label>
                <input value={form.display_name} onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value, slug: f.slug || slugify(e.target.value) }))} required className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1 flex items-center gap-1"><Globe className="h-3 w-3" />Link do cardápio</label>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-500 whitespace-nowrap">/</span>
                  <input value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))} placeholder="minha-loja" className="flex-1 min-w-0 rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
                </div>
                {form.slug && <p className="mt-1 text-[11px] text-cyan-300/70">Pedido online: https://nextdeliverycontrol.base44.app/{form.slug} · Mesa: https://nextdeliverycontrol.base44.app/{form.slug}/mesa</p>}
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

            <div className="grid grid-cols-2 gap-3 pt-2">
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

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1"><Truck className="inline h-3 w-3" /> Taxa de entrega padrão</label>
                <input inputMode="decimal" value={form.delivery_fee_default} onChange={(e) => setForm((f) => ({ ...f, delivery_fee_default: Number(e.target.value) || 0 }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Pedido mínimo</label>
                <input inputMode="decimal" value={form.min_order_value} onChange={(e) => setForm((f) => ({ ...f, min_order_value: Number(e.target.value) || 0 }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-400 mb-1"><Clock className="inline h-3 w-3" /> Tempo estimado de entrega</label>
                <input value={form.estimated_delivery_time} onChange={(e) => setForm((f) => ({ ...f, estimated_delivery_time: e.target.value }))} placeholder="30-45 min" className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.is_open} onChange={(e) => setForm((f) => ({ ...f, is_open: e.target.checked }))} className="rounded border-white/20 bg-black" />Loja aberta
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.accept_delivery} onChange={(e) => setForm((f) => ({ ...f, accept_delivery: e.target.checked }))} className="rounded border-white/20 bg-black" />Aceita delivery
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.accept_pickup} onChange={(e) => setForm((f) => ({ ...f, accept_pickup: e.target.checked }))} className="rounded border-white/20 bg-black" />Aceita retirada
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.accept_dine_in} onChange={(e) => setForm((f) => ({ ...f, accept_dine_in: e.target.checked }))} className="rounded border-white/20 bg-black" />Mesa/Local
              </label>
            </div>

            <button type="submit" disabled={save.isPending||!canEdit} className="flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-50">
              <Save className="h-4 w-4" />{save.isPending ? "Salvando..." : "Salvar configurações"}
            </button>
          </form>
        </div>
        <GeneralSettingsFlagsPanel organizationId={selectedOrganization} currentUser={currentUser} profile={profile}/>
        </>}
        {activeTab==="users"&&<TenantUsersPanel organizationId={selectedOrganization} currentUser={currentUser}/>}
        {activeTab==="fees"&&<DeliveryZonesPanel organizationId={selectedOrganization} currentUser={currentUser} profile={profile}/>}
        {activeTab==="design"&&<StorefrontDesignPanel organizationId={selectedOrganization} currentUser={currentUser} profile={profile}/>}
        {activeTab==="availability"&&<OnlineChannelControl organizationId={selectedOrganization} currentUser={currentUser}/>}
      </div>
    );
  };

  return { StorePanel };
}
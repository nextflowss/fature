import { useEffect, useMemo, useRef, useState } from "react";
import PosKitchenDispatch from "@/components/delivery/kitchen/PosKitchenDispatch";
import ProductCustomizer from "@/components/delivery/ProductCustomizer";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Search, Plus, Minus, Trash2, X, ShoppingCart, Utensils, Store, Check, Clock, Receipt, Wallet } from "lucide-react";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

const PAYMENT_METHODS = [
  { value: "PIX", label: "PIX" },
  { value: "Dinheiro", label: "Dinheiro" },
  { value: "Cartão de crédito", label: "Cartão crédito" },
  { value: "Cartão de débito", label: "Cartão débito" },
];

export default function PosPanel({ selectedOrganization, currentUser }) {
  const [mode, setMode] = useState("counter");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [activeTable, setActiveTable] = useState(null);
  const [discount, setDiscount] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [submitting, setSubmitting] = useState(false);
  const [lastCounterSale, setLastCounterSale] = useState(null);
  const [notes, setNotes] = useState("");
  const saving = useRef(false);

  const productsQuery = useQuery({
    queryKey: ["pos-products", selectedOrganization],
    enabled: Boolean(selectedOrganization),
    queryFn: async () => {
      const res = await base44.entities.Product.filter(
        { organization_id: selectedOrganization, active: true },
        { sort: "sort_order", limit: 500 }
      );
      return Array.isArray(res) ? res : (res.items || []);
    },
    staleTime: 60000,
  });

  const groupsQuery = useQuery({
    queryKey: ["pos-complement-groups", selectedOrganization],
    enabled: Boolean(selectedOrganization),
    queryFn: async () => {
      const res = await base44.entities.ComplementGroup.filter({ organization_id: selectedOrganization, active: true }, { limit: 200 });
      return Array.isArray(res) ? res : (res.items || []);
    },
    staleTime: 30000,
  });

  const tablesQuery = useQuery({
    queryKey: ["pos-tables", selectedOrganization],
    enabled: Boolean(selectedOrganization),
    queryFn: async () => {
      const res = await base44.entities.PosSale.filter(
        { organization_id: selectedOrganization, sale_type: "table", table_status: "open" },
        { sort: "-opened_at", limit: 100 }
      );
      return Array.isArray(res) ? res : (res.items || []);
    },
    staleTime: 10000,
    refetchInterval: 15000,
  });

  useEffect(() => {
    const unsub = base44.entities.PosSale.subscribe(() => tablesQuery.refetch());
    return unsub;
  }, []);

  const categories = useMemo(() => {
    const map = new Map();
    (productsQuery.data || []).forEach((p) => { if (p.category_id && !map.has(p.category_id)) map.set(p.category_id, p.category_id); });
    return [...map.values()];
  }, [productsQuery.data]);

  const filteredProducts = useMemo(() => {
    const term = search.toLowerCase().trim();
    return (productsQuery.data || []).filter((p) => p.available !== false && (p.stock_enabled !== true || Number(p.stock_quantity || 0) > 0) && (!term || p.name?.toLowerCase().includes(term)));
  }, [productsQuery.data, search]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const subtotal = cart.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const discountValue = Math.min(Number(discount) || 0, subtotal);
  const total = subtotal - discountValue;

  const addToCart = (entry) => {
    const productId = entry.product_id || entry.id;
    const selections = entry.selections || [];
    const notes = entry.notes || "";
    const lineKey = JSON.stringify([productId, selections, notes]);
    const price = Number(entry.price || 0);
    const quantity = Number(entry.quantity || 1);
    setCart((prev) => {
      const current = prev.find(i => i.line_key === lineKey || (!i.line_key && i.product_id === productId && selections.length === 0 && !notes));
      if (current) return prev.map(i => (i.line_key || i.product_id) === (current.line_key || current.product_id) ? { ...i, quantity: Math.min(999, i.quantity + quantity) } : i);
      return [...prev, { product_id: productId, line_key: lineKey, name: entry.name, unit_price: price, quantity, notes, selected_complements: entry.selected_complements || [] }];
    });
  };

  const handleProductPick = product => {
    const groups = groupsQuery.data || [];
    if (groups.some(g => (g.product_ids || []).includes(product.id))) setSelectedProduct(product);
    else addToCart(product);
  };

  const updateQty = (lineKey, delta) => setCart(prev => prev.map(i => (i.line_key || i.product_id) === lineKey ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter(i => i.quantity > 0));
  const removeFromCart = lineKey => setCart(prev => prev.filter(i => (i.line_key || i.product_id) !== lineKey));

  const resetCart = () => { setCart([]); setDiscount(""); setNotes(""); setCheckoutOpen(false); };

  const openTable = async () => {
    const label = `Mesa ${String(tablesQuery.data?.length + 1).padStart(2, "0")}`;
    try {
      const res = await base44.entities.PosSale.create({
        organization_id: selectedOrganization,
        sale_type: "table",
        table_label: label,
        table_status: "open",
        items: [],
        subtotal: 0,
        total: 0,
        payment_status: "pending",
        status: "open",
        operator_email: currentUser?.email || "",
        opened_at: new Date().toISOString(),
      });
      setActiveTable(res);
      setNotes("");
      setCart([]);
      tablesQuery.refetch();
      toast.success(`${label} aberta`);
    } catch (e) { toast.error("Erro ao abrir mesa"); }
  };

  const selectTable = (table) => { setActiveTable(table); setCart(table.items || []); setNotes(table.notes || ""); setDiscount(""); };

  const saveTableItems = async () => {
    if (!activeTable || saving.current) return;
    saving.current = true;
    setSubmitting(true);
    try {
      const saved = await base44.entities.PosSale.update(activeTable.id, {
        items: cart, subtotal, discount: discountValue, total, notes,
        kitchen_dispatch_pending: true,
      });
      setActiveTable(saved);
      tablesQuery.refetch();
      toast.success("Itens salvos. Envie os itens à cozinha no aviso acima.");
    } catch (e) { toast.error("Erro ao salvar mesa"); }
    finally { saving.current = false; setSubmitting(false); }
  };

  const completeSale = async () => {
    if (saving.current) return;
    if (mode === "table" && !activeTable) { toast.error("Abra ou selecione uma mesa."); return; }
    if (!cart.length) { toast.error("Carrinho vazio"); return; }
    saving.current = true;
    setSubmitting(true);
    try {
      if (mode === "table" && activeTable) {
        await base44.entities.PosSale.update(activeTable.id, {
          items: cart, subtotal, discount: discountValue, total, notes,
          kitchen_dispatch_pending: true,
          payment_method: paymentMethod, payment_status: "paid",
          table_status: "closed", status: "completed",
          closed_at: new Date().toISOString(),
        });
        setActiveTable(null);
      } else {
        const saved = await base44.entities.PosSale.create({
          organization_id: selectedOrganization,
          sale_type: "counter",
          items: cart, subtotal, discount: discountValue, total, notes,
          kitchen_dispatch_pending: true,
          payment_method: paymentMethod, payment_status: "paid",
          status: "completed",
          operator_email: currentUser?.email || "",
          opened_at: new Date().toISOString(),
          closed_at: new Date().toISOString(),
        });
        setLastCounterSale(saved);
      }
      resetCart();
      tablesQuery.refetch();
      toast.success("Venda finalizada! Itens pendentes em Pedidos → PDV: a enviar.");
    } catch (e) { toast.error("Erro ao finalizar venda"); }
    finally { saving.current = false; setSubmitting(false); }
  };

  const openTables = tablesQuery.data || [];

  return (
    <div className="space-y-4">
      {/* Mode switcher */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/8 bg-white/[0.035] p-2">
        <button onClick={() => { setMode("counter"); setActiveTable(null); resetCart(); }} className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition ${mode === "counter" ? "bg-cyan-400/15 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04]"}`}>
          <Store className="h-4 w-4" /> Venda balcão
        </button>
        <button onClick={() => setMode("table")} className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition ${mode === "table" ? "bg-cyan-400/15 text-cyan-200" : "text-slate-500 hover:bg-white/[0.04]"}`}>
          <Utensils className="h-4 w-4" /> Mesas
        </button>
      </div>

      <PosKitchenDispatch key={`${selectedOrganization}:${activeTable?.id || lastCounterSale?.id || "none"}`} sale={mode === "table" ? activeTable : lastCounterSale} organization={selectedOrganization} currentUser={currentUser} onSent={(id) => { setActiveTable((sale) => sale?.id === id ? { ...sale, kitchen_dispatch_pending: false } : sale); setLastCounterSale((sale) => sale?.id === id ? null : sale); }} />

      {/* Table management bar */}
      {mode === "table" && (
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold text-white">Mesas abertas</h3>
            <button onClick={openTable} className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200"><Plus className="h-4 w-4" />Abrir mesa</button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {openTables.length === 0 ? (
              <p className="col-span-full py-6 text-center text-sm text-slate-500">Nenhuma mesa aberta</p>
            ) : openTables.map((t) => (
              <button key={t.id} onClick={() => selectTable(t)} className={`rounded-xl border p-3 text-left transition ${activeTable?.id === t.id ? "border-cyan-400/30 bg-cyan-400/[0.08]" : "border-white/8 bg-black/20 hover:bg-white/[0.04]"}`}>
                <p className="text-sm font-bold text-white">{t.table_label}</p>
                <p className="mt-1 text-xs text-slate-500">{(t.items || []).length} item(ns)</p>
                <p className="mt-1 text-sm font-bold text-emerald-300">{money.format(Number(t.total || 0))}</p>
                <p className="mt-0.5 text-[10px] text-slate-600">{t.opened_at ? timeFmt.format(new Date(t.opened_at)) : ""}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        {/* Product grid */}
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4">
          <div className="relative mb-4">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto..." className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none focus:border-cyan-400/40" />
          </div>
          {groupsQuery.isError && <p role="alert" className="mb-3 rounded-xl border border-rose-400/25 p-3 text-xs text-rose-300">Não foi possível carregar os complementos. Atualize a página antes de registrar vendas.</p>}
          {groupsQuery.isLoading && <p className="mb-3 text-xs text-slate-500">Carregando as opções do cardápio...</p>}
          {productsQuery.isLoading ? (
            <div className="flex min-h-[200px] items-center justify-center"><Clock className="h-6 w-6 animate-spin text-cyan-300" /></div>
          ) : filteredProducts.length === 0 ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center text-center">
              <Receipt className="mb-2 h-8 w-8 text-slate-600" />
              <p className="text-sm text-slate-500">Nenhum produto cadastrado</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {filteredProducts.map((p) => (
                <button key={p.id} disabled={groupsQuery.isLoading || groupsQuery.isError} onClick={() => handleProductPick(p)} className="flex flex-col rounded-xl border border-white/8 bg-black/20 p-3 text-left transition hover:border-cyan-400/30 hover:bg-white/[0.04]">
                  {p.image_url && <img src={p.image_url} alt={p.name} className="mb-2 h-16 w-full rounded-lg object-cover" />}
                  <p className="line-clamp-2 text-xs font-semibold text-white">{p.name}</p>
                  <p className="mt-1 text-sm font-bold text-cyan-300">{money.format(Number(p.price || 0))}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Cart / ticket */}
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-semibold text-white">
              <ShoppingCart className="h-4 w-4" />
              {mode === "table" && activeTable ? activeTable.table_label : "Venda balcão"}
            </h3>
            {cart.length > 0 && <button onClick={resetCart} className="text-xs text-slate-500 hover:text-rose-300">Limpar</button>}
          </div>

          <div className="mt-3 max-h-[300px] space-y-2 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Selecione produtos para iniciar</p>
            ) : cart.map((item) => (
              <div key={item.line_key || item.product_id} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-200">{item.name}</p>
                  <p className="text-xs text-slate-500">{money.format(item.unit_price)}</p>
                  {(item.selected_complements || []).map((g, index) => <p key={index} className="text-[11px] text-slate-500">{g.group_name}: {(g.options || []).map(o => o.name).join(", ")}</p>)}
                  {item.notes && <p className="text-[11px] italic text-slate-500">{item.notes}</p>}
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => updateQty(item.line_key || item.product_id, -1)} className="w-6 h-6 rounded border border-white/10 flex items-center justify-center text-slate-400"><Minus className="h-3 w-3" /></button>
                  <span className="w-6 text-center text-xs font-bold text-white">{item.quantity}</span>
                  <button onClick={() => updateQty(item.line_key || item.product_id, 1)} className="w-6 h-6 rounded bg-cyan-400/20 flex items-center justify-center text-cyan-200"><Plus className="h-3 w-3" /></button>
                </div>
                <strong className="w-16 text-right text-xs text-emerald-300">{money.format(item.unit_price * item.quantity)}</strong>
                <button onClick={() => removeFromCart(item.line_key || item.product_id)} className="text-slate-600 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>

          {cart.length > 0 && (
            <div className="mt-3 border-t border-white/8 pt-3 space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Subtotal</span><span className="text-slate-300">{money.format(subtotal)}</span></div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500">Desconto</span>
                <input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="R$ 0,00" className="w-24 rounded-lg border border-white/10 bg-black px-2 py-1 text-right text-xs text-white outline-none focus:border-cyan-400/40" />
              </div>
              <div className="flex justify-between border-t border-white/8 pt-2"><strong className="text-white">Total</strong><strong className="text-lg text-emerald-300">{money.format(total)}</strong></div>

              <label className="dark block text-xs text-muted-foreground">Observações para a cozinha<textarea value={notes} maxLength={2000} onChange={(event) => setNotes(event.target.value)} placeholder="Ex.: sem cebola" className="mt-1 w-full rounded-lg border border-input bg-background p-2 text-sm text-foreground" /></label>
              {mode === "table" && activeTable && (
                <button disabled={submitting} onClick={saveTableItems} className="w-full rounded-xl border border-cyan-400/20 bg-cyan-400/5 py-2.5 text-xs font-bold text-cyan-200 disabled:opacity-50">{submitting ? "Salvando..." : "Salvar itens na mesa"}</button>
              )}

              <button disabled={submitting || (mode === "table" && !activeTable)} onClick={() => setCheckoutOpen(true)} className="w-full rounded-xl bg-cyan-300 py-3 text-sm font-bold text-black disabled:opacity-50">Finalizar venda</button>
            </div>
          )}
        </div>
      </div>

      {selectedProduct && <ProductCustomizer
        key={selectedProduct.id}
        product={selectedProduct}
        groups={(groupsQuery.data || []).map(group => ({ ...group, options: (group.options || []).filter(o => o.active !== false) }))}
        primaryColor="#0891b2"
        onClose={() => setSelectedProduct(null)}
        onAdd={addToCart}
      />}

      {/* Checkout modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setCheckoutOpen(false)} />
          <div className="relative w-full sm:max-w-sm bg-[#0a0a0a] rounded-t-2xl sm:rounded-2xl border border-white/10 p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-bold text-white"><Wallet className="h-5 w-5 text-cyan-300" />Pagamento</h3>
              <button onClick={() => setCheckoutOpen(false)} className="text-slate-500 hover:text-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-4 text-center">
              <p className="text-sm text-slate-500">Total a pagar</p>
              <p className="text-3xl font-bold text-emerald-300">{money.format(total)}</p>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button key={m.value} onClick={() => setPaymentMethod(m.value)} className={`rounded-xl border py-3 text-sm font-semibold transition ${paymentMethod === m.value ? "border-cyan-400/40 bg-cyan-400/15 text-cyan-200" : "border-white/10 text-slate-400 hover:bg-white/[0.04]"}`}>{m.label}</button>
              ))}
            </div>
            <button disabled={submitting} onClick={completeSale} className="mt-5 w-full rounded-xl bg-emerald-400 py-3 text-sm font-bold text-black disabled:opacity-50">
              {submitting ? "Processando..." : <><Check className="mr-1 inline h-4 w-4" />Confirmar venda</>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
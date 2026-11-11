import { useState } from "react";
import { Plus, Pencil, Trash2, X, GripVertical, Eye, EyeOff, Star, Search, Package, FolderPlus, Folder } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import CatalogOperationsPanel from "@/components/delivery/CatalogOperationsPanel";
import ComplementGroupsPanel from "@/components/delivery/ComplementGroupsPanel";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function createProductsPanel(ctx) {
  const { selectedOrganization, currentUser } = ctx;

  const ProductsPanel = () => {
    const queryClient = useQueryClient();
    const [tab, setTab] = useState("products");
    const [search, setSearch] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [editingProduct, setEditingProduct] = useState(null);
    const [editingCategory, setEditingCategory] = useState(null);
    const [productFormOpen, setProductFormOpen] = useState(false);
    const [categoryFormOpen, setCategoryFormOpen] = useState(false);

    const { data: categories = [] } = useQuery({
      queryKey: ["product-categories", selectedOrganization],
      queryFn: async () => {
        const res = await base44.entities.ProductCategory.filter({ organization_id: selectedOrganization }, { sort: "sort_order", limit: 200 });
        return res.items || [];
      },
      enabled: !!selectedOrganization,
    });

    const { data: products = [], isLoading } = useQuery({
      queryKey: ["products", selectedOrganization],
      queryFn: async () => {
        const res = await base44.entities.Product.filter({ organization_id: selectedOrganization }, { sort: "sort_order", limit: 500 });
        return res.items || [];
      },
      enabled: !!selectedOrganization,
    });

    const filteredProducts = products.filter((p) => {
      const matchSearch = !search || p.name?.toLowerCase().includes(search.toLowerCase());
      const matchCat = categoryFilter === "all" || p.category_id === categoryFilter;
      return matchSearch && matchCat;
    });

    const categoryName = (id) => categories.find((c) => c.id === id)?.name || "Sem categoria";

    const saveProduct = useMutation({
      mutationFn: async (data) => {
        if (data.id) {
          const { id, ...rest } = data;
          return base44.entities.Product.update(id, rest);
        }
        return base44.entities.Product.create({ ...data, organization_id: selectedOrganization });
      },
      onSuccess: () => { toast.success("Produto salvo"); queryClient.invalidateQueries({ queryKey: ["products"] }); setProductFormOpen(false); setEditingProduct(null); },
      onError: (e) => toast.error("Erro ao salvar: " + e.message),
    });

    const deleteProduct = useMutation({
      mutationFn: (id) => base44.entities.Product.delete(id),
      onSuccess: () => { toast.success("Produto removido"); queryClient.invalidateQueries({ queryKey: ["products"] }); },
      onError: () => toast.error("Erro ao remover"),
    });

    const saveCategory = useMutation({
      mutationFn: async (data) => {
        if (data.id) {
          const { id, ...rest } = data;
          return base44.entities.ProductCategory.update(id, rest);
        }
        return base44.entities.ProductCategory.create({ ...data, organization_id: selectedOrganization });
      },
      onSuccess: () => { toast.success("Categoria salva"); queryClient.invalidateQueries({ queryKey: ["product-categories"] }); setCategoryFormOpen(false); setEditingCategory(null); },
      onError: (e) => toast.error("Erro ao salvar: " + e.message),
    });

    const deleteCategory = useMutation({
      mutationFn: (id) => base44.entities.ProductCategory.delete(id),
      onSuccess: () => { toast.success("Categoria removida"); queryClient.invalidateQueries({ queryKey: ["product-categories"] }); },
      onError: () => toast.error("Erro ao remover categoria"),
    });

    const toggleAvailability = useMutation({
      mutationFn: async ({ id, available }) => base44.entities.Product.update(id, { available }),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
    });

    const toggleFeatured = useMutation({
      mutationFn: async ({ id, featured }) => base44.entities.Product.update(id, { featured }),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
    });

    return (
      <div className="space-y-5">
        {/* Tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => setTab("products")} className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${tab === "products" ? "bg-cyan-400/15 text-cyan-200" : "bg-white/[0.035] text-slate-400"}`}>
            <Package className="inline h-3.5 w-3.5 mr-1.5" />Produtos
          </button>
          <button onClick={() => setTab("categories")} className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${tab === "categories" ? "bg-cyan-400/15 text-cyan-200" : "bg-white/[0.035] text-slate-400"}`}>
            <Folder className="inline h-3.5 w-3.5 mr-1.5" />Categorias
          </button>
          <button onClick={() => setTab("complements")} className={"shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition " + (tab === "complements" ? "bg-cyan-400/15 text-cyan-200" : "bg-white/[0.035] text-slate-400")}>Complementos</button>
          <button onClick={() => setTab("availability")} className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${tab === "availability" ? "bg-cyan-400/15 text-cyan-200" : "bg-white/[0.035] text-slate-400"}`}>Disponibilidade</button>
          <button onClick={() => setTab("inventory")} className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${tab === "inventory" ? "bg-cyan-400/15 text-cyan-200" : "bg-white/[0.035] text-slate-400"}`}>Estoque</button>
        </div>

        {tab === "products" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="font-semibold text-white">Produtos do cardápio</h2>
                <button onClick={() => { setEditingProduct(null); setProductFormOpen(true); }} className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200">
                  <Plus className="h-4 w-4" />Novo produto
                </button>
              </div>

              <label className="relative block mb-3">
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar produto..." className="w-full rounded-xl border border-white/10 bg-black py-2.5 pl-10 pr-4 text-sm text-white outline-none focus:border-cyan-400/40" />
              </label>

              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="w-full rounded-lg border border-white/10 bg-black px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-400/40">
                <option value="all">Todas as categorias</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {isLoading ? (
              <div className="text-center py-8 text-slate-500 text-sm">Carregando produtos...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5 text-center">
                <Package className="h-8 w-8 text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-500">Nenhum produto cadastrado</p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredProducts.map((product) => (
                  <div key={product.id} className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.035] p-3">
                    {product.image_url ? (
                      <img src={product.image_url} alt={product.name} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-white/[0.04] flex items-center justify-center shrink-0"><Package className="h-5 w-5 text-slate-600" /></div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{product.name}</p>
                      <p className="text-xs text-slate-500">{categoryName(product.category_id)} · {money.format(product.price)}</p>
                    </div>
                    <button onClick={() => toggleFeatured.mutate({ id: product.id, featured: !product.featured })} className={`p-1.5 rounded-lg transition ${product.featured ? "text-amber-300" : "text-slate-600 hover:text-slate-400"}`}>
                      <Star className={`h-4 w-4 ${product.featured ? "fill-current" : ""}`} />
                    </button>
                    <button onClick={() => toggleAvailability.mutate({ id: product.id, available: !product.available })} className={`p-1.5 rounded-lg transition ${product.available ? "text-emerald-300" : "text-slate-600"}`}>
                      {product.available ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                    <button onClick={() => { setEditingProduct(product); setProductFormOpen(true); }} className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => { if (confirm("Remover este produto?")) deleteProduct.mutate(product.id); }} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "categories" && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-white">Categorias</h2>
                <button onClick={() => { setEditingCategory(null); setCategoryFormOpen(true); }} className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200">
                  <FolderPlus className="h-4 w-4" />Nova categoria
                </button>
              </div>
            </div>
            {categories.length === 0 ? (
              <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5 text-center">
                <Folder className="h-8 w-8 text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-500">Nenhuma categoria cadastrada</p>
              </div>
            ) : (
              <div className="space-y-2">
                {categories.map((cat) => (
                  <div key={cat.id} className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.035] p-3">
                    <GripVertical className="h-4 w-4 text-slate-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white">{cat.name}</p>
                      <p className="text-xs text-slate-500">{products.filter((p) => p.category_id === cat.id).length} produto(s)</p>
                    </div>
                    <button onClick={() => { setEditingCategory(cat); setCategoryFormOpen(true); }} className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300"><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => { if (confirm("Remover esta categoria?")) deleteCategory.mutate(cat.id); }} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "complements" && <ComplementGroupsPanel key={selectedOrganization} organizationId={selectedOrganization} products={products} canEdit={currentUser?.role === "admin"} />}
        {(tab === "availability" || tab === "inventory") && <CatalogOperationsPanel mode={tab} products={products} categories={categories} selectedOrganization={selectedOrganization} canEdit={currentUser?.role === "admin"} onChanged={() => queryClient.invalidateQueries({ queryKey: ["products", selectedOrganization] })} />}

        {/* Product form modal */}
        {productFormOpen && (
          <ProductForm
            product={editingProduct}
            categories={categories}
            onSave={(data) => saveProduct.mutate(data)}
            onClose={() => { setProductFormOpen(false); setEditingProduct(null); }}
            saving={saveProduct.isPending}
            canEditInventory={currentUser?.role === "admin"}
          />
        )}

        {/* Category form modal */}
        {categoryFormOpen && (
          <CategoryForm
            category={editingCategory}
            onSave={(data) => saveCategory.mutate(data)}
            onClose={() => { setCategoryFormOpen(false); setEditingCategory(null); }}
            saving={saveCategory.isPending}
          />
        )}
      </div>
    );
  };

  return { ProductsPanel };
}

function ProductForm({ product, categories, onSave, onClose, saving, canEditInventory }) {
  const [form, setForm] = useState({
    name: product?.name || "",
    description: product?.description || "",
    price: product?.price || "",
    cost: product?.cost || "",
    category_id: product?.category_id || "",
    image_url: product?.image_url || "",
    available: product?.available ?? true,
    featured: product?.featured ?? false,
    stock_enabled: product?.stock_enabled ?? false,
    stock_quantity: product?.stock_quantity ?? 0,
    min_stock_alert: product?.min_stock_alert ?? 0,
    sort_order: product?.sort_order || 0,
    id: product?.id || null,
  });

  const handleImageUpload = async (file) => {
    try {
      const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
      setForm((f) => ({ ...f, image_url: file_url }));
    } catch { toast.error("Erro ao enviar imagem"); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-zinc-950 border border-white/10 rounded-t-2xl sm:rounded-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-white/8">
          <h3 className="font-bold text-white">{product ? "Editar produto" : "Novo produto"}</h3>
          <button onClick={onClose} className="p-1 text-slate-400"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="flex-1 overflow-y-auto p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Nome *</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Descrição</label>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Preço (R$) *</label>
              <input inputMode="decimal" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))} required className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Custo (R$)</label>
              <input inputMode="decimal" value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: Number(e.target.value) || 0 }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Categoria</label>
            <select value={form.category_id} onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40">
              <option value="">Selecione...</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Imagem</label>
            {form.image_url && <img src={form.image_url} alt="Preview" className="w-20 h-20 rounded-lg object-cover mb-2" />}
            <input type="file" accept="image/*" onChange={(e) => { if (e.target.files?.[0]) handleImageUpload(e.target.files[0]); }} className="w-full text-xs text-slate-400 file:mr-2 file:rounded-lg file:border-0 file:bg-white/5 file:px-3 file:py-1.5 file:text-xs file:text-white" />
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={form.available} onChange={(e) => setForm((f) => ({ ...f, available: e.target.checked }))} className="rounded border-white/20 bg-black" />Disponível
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={form.featured} onChange={(e) => setForm((f) => ({ ...f, featured: e.target.checked }))} className="rounded border-white/20 bg-black" />Destaque
            </label>
          </div>
          <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-300"><input type="checkbox" disabled={!canEditInventory} checked={form.stock_enabled} onChange={(e) => setForm(f => ({ ...f, stock_enabled: e.target.checked }))} />Controlar estoque deste produto</label>
            {form.stock_enabled && <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">Saldo atual<input type="number" min="0" step="1" disabled={!canEditInventory} value={form.stock_quantity} onChange={e => setForm(f => ({ ...f, stock_quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black p-2 text-white" /></label>
              <label className="text-xs text-slate-400">Alerta mínimo<input type="number" min="0" step="1" disabled={!canEditInventory} value={form.min_stock_alert} onChange={e => setForm(f => ({ ...f, min_stock_alert: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black p-2 text-white" /></label>
            </div>}
            <p className="text-[11px] leading-4 text-slate-500">Saldo informativo enquanto a baixa automática por pedido não for validada. Não representa reserva ou garantia de estoque.</p>
          </div>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-50">{saving ? "Salvando..." : "Salvar"}</button>
            <button type="button" onClick={onClose} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CategoryForm({ category, onSave, onClose, saving }) {
  const [form, setForm] = useState({
    name: category?.name || "",
    description: category?.description || "",
    sort_order: category?.sort_order || 0,
    active: category?.active ?? true,
    id: category?.id || null,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full sm:max-w-sm bg-zinc-950 border border-white/10 rounded-t-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between p-4 border-b border-white/8">
          <h3 className="font-bold text-white">{category ? "Editar categoria" : "Nova categoria"}</h3>
          <button onClick={onClose} className="p-1 text-slate-400"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); onSave(form); }} className="p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Nome *</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Descrição</label>
            <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-xl border border-white/10 bg-black px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/40" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className="rounded border-white/20 bg-black" />Ativa
          </label>
          <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-300"><input type="checkbox" disabled={!canEditInventory} checked={form.stock_enabled} onChange={(e) => setForm(f => ({ ...f, stock_enabled: e.target.checked }))} />Controlar estoque deste produto</label>
            {form.stock_enabled && <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">Saldo atual<input type="number" min="0" step="1" disabled={!canEditInventory} value={form.stock_quantity} onChange={e => setForm(f => ({ ...f, stock_quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black p-2 text-white" /></label>
              <label className="text-xs text-slate-400">Alerta mínimo<input type="number" min="0" step="1" disabled={!canEditInventory} value={form.min_stock_alert} onChange={e => setForm(f => ({ ...f, min_stock_alert: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} className="mt-1 w-full rounded-lg border border-white/10 bg-black p-2 text-white" /></label>
            </div>}
            <p className="text-[11px] leading-4 text-slate-500">Saldo informativo enquanto a baixa automática por pedido não for validada. Não representa reserva ou garantia de estoque.</p>
          </div>
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={saving} className="flex-1 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-50">{saving ? "Salvando..." : "Salvar"}</button>
            <button type="button" onClick={onClose} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300">Cancelar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
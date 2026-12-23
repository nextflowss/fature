import { useEffect, useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Search, ShoppingCart, Plus, Minus, X, MapPin, Phone, Clock, MessageCircle, ShoppingBag, UtensilsCrossed, AlertCircle, Truck } from "lucide-react";
import { CheckoutFlow } from "@/components/delivery/CheckoutFlow";
import ProductCustomizer from "@/components/delivery/ProductCustomizer";
import StorefrontProductCard from "@/components/delivery/store/StorefrontProductCard";
import ServiceRequestDialog from "@/components/delivery/store/ServiceRequestDialog";
import {businessVertical,catalogLabels} from "@/components/delivery/store/businessModel.mjs";
import {contrastText,effectiveStorefrontDesign,readableBrandText} from "@/components/delivery/store/storefrontDesignModel.mjs";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function StoreMenu({mode="online"}) {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const defaultTable=String(searchParams.get("mesa")||"").slice(0,60);
  const isTable=mode==="table";
  const [store, setStore] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [complementGroups, setComplementGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState(null);
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedService, setSelectedService] = useState(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await base44.functions.invoke("getPublicMenu", { slug });
        if (cancelled) return;
        if (res.data?.error) { setError(res.data.error); setLoading(false); return; }
        setStore(res.data.store);
        setCategories(res.data.categories || []);
        setProducts(res.data.products || []);
        setComplementGroups(res.data.complement_groups || []);
        if (res.data.categories?.length) setActiveCategory("all");
      } catch (e) {
        if (!cancelled) setError(e.message || "Erro ao carregar cardápio");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  const filteredProducts = products.filter((p) => {
    const matchSearch = !search || p.name?.toLowerCase().includes(search.toLowerCase()) || p.description?.toLowerCase().includes(search.toLowerCase());
    const matchCategory = activeCategory === "all" || activeCategory === null || p.category_id === activeCategory;
    return matchSearch && matchCategory;
  });

  const featuredProducts = products.filter((p) => p.featured && p.available);
  const vertical=businessVertical(store?.business_vertical);
  const isService=vertical==="services";
  const labels=catalogLabels(vertical);
  const modeAvailable=isService?Boolean(store?.is_open&&store?.service_booking_enabled):isTable?store?.accept_dine_in:Boolean(store?.accept_delivery||store?.accept_pickup);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  const addToCart = (entry) => {
    const line = entry.product_id ? entry : { id: crypto.randomUUID(), product_id: entry.id, name: entry.name, price: Number(entry.price), quantity: 1, selections: [], option_labels: [], notes: "" };
    const signature = JSON.stringify([line.product_id, line.selections || [], line.notes || ""]);
    setCart((prev) => {
      const current = prev.find((item) => item.signature === signature);
      if (current && current.quantity + line.quantity <= 30) return prev.map(item => item.id === current.id ? { ...item, quantity: item.quantity + line.quantity } : item);
      return [...prev, { ...line, signature }];
    });
    setCartOpen(true);
  };

  // Always open the product details: this is where required complements must be
  // answered in the configured order before the item can enter the cart.
  const startOrder = product => { if (modeAvailable && product.available!==false) {
    if(isService)setSelectedService(product); else setSelectedProduct(product);
  } };

  const updateQty = (id, delta) => {
    setCart((prev) => prev.map((item) => item.id === id ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item).filter((item) => item.quantity > 0));
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="w-8 h-8 border-4 border-slate-200 border-t-cyan-500 rounded-full animate-spin" />
    </div>
  );

  if (error) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white p-6 text-center">
      <ShoppingBag className="h-12 w-12 text-slate-300 mb-4" />
      <h1 className="text-xl font-bold text-slate-800 mb-2">Loja não encontrada</h1>
      <p className="text-slate-500 text-sm">{error}</p>
      <Link to="/" className="mt-4 text-cyan-600 font-semibold text-sm">Voltar ao início</Link>
    </div>
  );

  const design=effectiveStorefrontDesign(store);
  const primaryColor=design.primary_color;
  const buttonText=contrastText(primaryColor);
  const listGridClass=design.menu_layout==="grid"?"grid grid-cols-2 gap-3 sm:grid-cols-3":"grid grid-cols-1 gap-3 sm:grid-cols-2";

  return (
    <div className="relative min-h-screen" style={{backgroundColor:design.page_background_color}}>
      {design.page_background_url&&<div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-[0.13]" style={{backgroundImage:`url(${JSON.stringify(design.page_background_url)})`}}/>}
      {/* Header / Banner */}
      <div className="relative h-48 overflow-hidden sm:h-64" style={{backgroundColor:design.header_background_color}}>
        {store?.banner_url ? (
          <img src={store.banner_url} alt={store.display_name} className="w-full h-full object-cover" />
        ) : (
          <div className="h-full w-full" style={{background:`linear-gradient(125deg, ${primaryColor}, ${design.header_background_color})`}} />
        )}
        {store?.banner_url&&<div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />}
        <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6">
          <div className="mx-auto max-w-5xl flex items-end gap-4">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-transparent sm:h-28 sm:w-28">
              {store?.logo_url?<img src={store.logo_url} alt={store.display_name} className="h-full w-full rounded-2xl object-contain"/>:<span className="text-2xl font-black" style={{color:design.header_text_color}}>{store?.display_name?.charAt(0)||"N"}</span>}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <h1 className="truncate text-xl font-black sm:text-2xl" style={{color:design.header_text_color}}>{store?.display_name}</h1>
              <div className="flex items-center gap-2 mt-1">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${modeAvailable ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"}`}>
                  {modeAvailable ? (isService?"Aceitando agendamentos":isTable?"Mesa disponível":"Aceitando pedidos") : "Indisponível no momento"}
                </span>
                {!isTable&&store?.accept_delivery && <span className="hidden text-xs sm:inline" style={{color:design.header_text_color}}>Delivery</span>}
                {!isTable&&store?.accept_pickup && <span className="hidden text-xs sm:inline" style={{color:design.header_text_color}}>Retirada</span>}
                {isTable&&<span className="hidden text-xs sm:inline" style={{color:design.header_text_color}}>Autoatendimento na mesa</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="relative mx-auto max-w-5xl px-4 py-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">{isTable?<><UtensilsCrossed className="h-3.5 w-3.5"/>Cardápio da mesa</>:<><ShoppingBag className="h-3.5 w-3.5"/>{isService?"Catálogo de serviços":vertical==="retail"?"Catálogo de produtos":"Delivery e retirada"}</>}</span>
          {isTable?<Link to={"/"+store?.slug} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{color:readableBrandText(design.accent_color,"#ffffff")}}>Ir para entrega/retirada</Link>:store?.accept_dine_in&&<Link to={"/"+store?.slug+"/mesa"} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" style={{color:readableBrandText(design.accent_color,"#ffffff")}}>Pedir na mesa</Link>}
        </div>
        {isTable&&<div className="mb-4 rounded-xl border border-cyan-100 bg-cyan-50 p-3 text-xs leading-5 text-slate-700">
          <strong className="block text-slate-900">Faça seu pedido sem chamar o garçom.</strong>
          Escolha os itens, personalize, informe o número da mesa e confirme. O pagamento é feito ao fechar a conta.
          {defaultTable&&<span className="mt-1 block font-bold text-cyan-800">Mesa indicada pelo link: {defaultTable}</span>}
        </div>}
        {!modeAvailable&&<div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>
          <div><strong className="block">Este canal está temporariamente fechado.</strong>
          Você pode consultar os produtos, mas não concluir novos pedidos por aqui.</div>
        </div>}
        {design.welcome_message&&<div className="mb-4 rounded-xl p-3 text-sm leading-6" style={{backgroundColor:design.welcome_background_color,color:design.welcome_text_color}}>{design.welcome_message}</div>}
        {/* Info bar */}
        <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {store?.address_city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{store.address_district ? `${store.address_district}, ` : ""}{store.address_city}</span>}
          {store?.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{store.phone}</span>}
          {store?.estimated_delivery_time && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{store.estimated_delivery_time}</span>}
          {store?.accept_delivery&&store?.show_delivery_fee_on_menu!==false&&<span className="inline-flex items-center gap-1"><Truck className="h-3.5 w-3.5"/>{store.delivery_zones_configured?"Entrega: taxa por bairro":store.delivery_fee_default===null||store.delivery_fee_default===undefined||store.delivery_fee_default===""?"Taxa de entrega: a confirmar":"Entrega: "+money.format(Number(store.delivery_fee_default))}</span>}
          {store?.accept_delivery&&store?.require_delivery_minimum!==false&&Number(store.min_order_value||0)>0&&<span className="text-[11px]">Pedido mínimo: {money.format(Number(store.min_order_value||0))}</span>}
          {store?.show_whatsapp_button!==false&&store?.whatsapp_number && <a href={`https://wa.me/55${store.whatsapp_number.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-600 font-semibold"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={labels.search} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-cyan-400" />
        </div>

        {/* Category chips */}
        {categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-2 mb-4 -mx-4 px-4">
            <button onClick={() => setActiveCategory("all")} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${activeCategory === "all" ? "text-white" : "bg-white border border-slate-200 text-slate-600"}`} style={activeCategory === "all" ? { background: primaryColor,color:buttonText } : {}}>Todos</button>
            {categories.map((cat) => (
              <button key={cat.id} onClick={() => setActiveCategory(cat.id)} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${activeCategory === cat.id ? "text-white" : "bg-white border border-slate-200 text-slate-600"}`} style={activeCategory === cat.id ? { background: primaryColor,color:buttonText } : {}}>{cat.name}</button>
            ))}
          </div>
        )}

        {/* Featured */}
        {!search && activeCategory === "all" && featuredProducts.length > 0 && (
          <div className="mb-6">
            <h2 className="mb-3 text-sm font-bold text-slate-800">Destaques</h2>
            <div className={listGridClass}>
              {featuredProducts.slice(0, 4).map((product) => (
                <StorefrontProductCard key={product.id} product={product} groups={complementGroups} primaryColor={primaryColor} layout={design.menu_layout} onOrder={() => startOrder(product)} canOrder={modeAvailable} buttonLabel={labels.button} isService={isService} />
              ))}
            </div>
          </div>
        )}

        {/* Products by category */}
        {categories.length > 0 ? categories.map((category) => {
          const catProducts = filteredProducts.filter((p) => p.category_id === category.id);
          if (catProducts.length === 0) return null;
          return (
            <div key={category.id} className="mb-6">
              <h2 className="mb-3 text-base font-bold text-slate-800">{category.name}</h2>
              <div className={listGridClass}>
                {catProducts.map((product) => (
                  <StorefrontProductCard key={product.id} product={product} groups={complementGroups} primaryColor={primaryColor} layout={design.menu_layout} onOrder={() => startOrder(product)} canOrder={modeAvailable} buttonLabel={labels.button} isService={isService} />
                ))}
              </div>
            </div>
          );
        }) : (
          <div className={listGridClass}>
            {filteredProducts.map((product) => (
              <StorefrontProductCard key={product.id} product={product} groups={complementGroups} primaryColor={primaryColor} layout={design.menu_layout} onOrder={() => startOrder(product)} canOrder={modeAvailable} buttonLabel={labels.button} isService={isService} />
            ))}
          </div>
        )}

        {filteredProducts.length === 0 && (
          <div className="text-center py-12">
            <ShoppingBag className="h-10 w-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 text-sm">Nenhum {isService?"serviço":"produto"} encontrado</p>
          </div>
        )}
      </div>

      {/* Cart bar */}
      {cartCount > 0 && modeAvailable && (
        <div className="fixed bottom-0 left-0 right-0 z-40 p-4">
          <div className="mx-auto max-w-3xl">
            <button onClick={() => setCartOpen(true)} className="flex w-full items-center justify-between rounded-xl px-4 py-3 font-bold shadow-lg" style={{background:primaryColor,color:buttonText}}>
              <span className="flex items-center gap-2"><ShoppingCart className="h-5 w-5" />{cartCount} {cartCount === 1 ? "item" : "itens"}</span>
              <span>{money.format(cartTotal)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setCartOpen(false)} />
          <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-800">Seu carrinho</h3>
              <button onClick={() => setCartOpen(false)} className="p-1 text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {cart.length === 0 ? (
                <p className="text-center text-slate-400 text-sm py-8">Carrinho vazio</p>
              ) : cart.map((item) => (
                <div key={item.id} className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500">{money.format(item.price)}</p>
                    {(item.option_labels || []).length > 0 && <p className="mt-1 text-xs text-slate-500">{item.option_labels.join(", ")}</p>}
                    {item.notes && <p className="text-xs italic text-slate-500">{item.notes}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => updateQty(item.id, -1)} className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600"><Minus className="h-3 w-3" /></button>
                    <span className="text-sm font-bold w-6 text-center">{item.quantity}</span>
                    <button onClick={() => updateQty(item.id, 1)} className="w-7 h-7 rounded-lg flex items-center justify-center text-white" style={{ background: primaryColor }}><Plus className="h-3 w-3" /></button>
                  </div>
                  <strong className="text-sm w-16 text-right text-slate-800">{money.format(item.price * item.quantity)}</strong>
                </div>
              ))}
            </div>
            {cart.length > 0 && (
              <div className="border-t border-slate-100 p-4 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Total</span>
                  <strong className="text-lg text-slate-800">{money.format(cartTotal)}</strong>
                </div>
                <button disabled={!modeAvailable} onClick={() => setCheckoutOpen(true)} className="w-full rounded-xl py-3 font-bold text-sm disabled:opacity-40" style={{background:primaryColor,color:buttonText}}>
                  Finalizar pedido
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Checkout modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setCheckoutOpen(false)} />
          <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="sticky top-0 flex items-center justify-between p-4 border-b border-slate-100 bg-white z-10">
              <h3 className="font-bold text-slate-800">Finalizar pedido</h3>
              <button onClick={() => setCheckoutOpen(false)} className="p-1 text-slate-400 hover:text-slate-600"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <CheckoutFlow
                store={store}
                mode={mode}
                defaultTable={defaultTable}
                cart={cart}
                cartTotal={cartTotal}
                primaryColor={primaryColor}
                onBack={() => { setCheckoutOpen(false); setCart([]); setCartOpen(false); }}
                onSuccess={() => { setCart([]); setCartOpen(false); }}
              />
            </div>
          </div>
        </div>
      )}

      {isService&&selectedService&&<ServiceRequestDialog store={store} service={selectedService} onClose={()=>setSelectedService(null)}/>}

      {/* Product customization respects linked complement groups. The server recalculates every price. */}
      {modeAvailable && selectedProduct && <ProductCustomizer
        key={selectedProduct.id}
        product={selectedProduct}
        groups={complementGroups}
        allowNotes={store?.show_order_notes!==false}
        primaryColor={primaryColor}
        onClose={() => setSelectedProduct(null)}
        onAdd={addToCart}
      />}

      {/* Bottom spacer for cart bar */}
      {cartCount > 0 && <div className="h-20" />}
    </div>
  );
}


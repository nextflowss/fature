import { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { ArrowLeft, Check, Loader2, Phone, User, Truck, Store, MessageCircle } from "lucide-react";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function CheckoutFlow({ store, cart, cartTotal, primaryColor, onBack, onSuccess }) {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const requestIdRef = useRef(crypto.randomUUID());

  const [form, setForm] = useState({
    customer_name: "",
    customer_phone: "",
    fulfillment_type: store?.accept_delivery !== false ? "delivery" : "pickup",
    address_street: "",
    address_number: "",
    address_district: "",
    address_city: store?.address_city || "",
    address_postal_code: "",
    address_reference: "",
    payment_method: "PIX",
    notes: "",
  });

  const update = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const canProceedStep1 = form.customer_name.trim().length >= 2 && form.customer_phone.replace(/\D/g, "").length >= 10;
  const canProceedStep2 = form.fulfillment_type === "pickup" || (form.address_street.trim() && form.address_district.trim());
  const deliveryFee = form.fulfillment_type === "delivery" ? Number(store?.delivery_fee_default || 0) : 0;
  const grandTotal = cartTotal + deliveryFee;

  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await base44.functions.invoke("createNativeOrder", {
        slug: store.slug,
        customer_name: form.customer_name,
        customer_phone: form.customer_phone,
        fulfillment_type: form.fulfillment_type,
        address_street: form.address_street,
        address_number: form.address_number,
        address_district: form.address_district,
        address_city: form.address_city,
        address_postal_code: form.address_postal_code,
        address_reference: form.address_reference,
        items: cart.map((item) => ({ product_id: item.product_id || item.id, quantity: item.quantity, selections: item.selections || [], notes: item.notes || "" })),
        client_request_id: requestIdRef.current,
        payment_method: form.payment_method,
        notes: form.notes,
      });
      const data = res.data || res;
      if (data.error) { setError(data.error); return; }
      setConfirmation(data);
      onSuccess?.();
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Não foi possível finalizar o pedido. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
        <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4" style={{ background: primaryColor }}>
          <Check className="h-8 w-8 text-white" />
        </div>
        <h2 className="text-xl font-bold text-slate-800">Pedido confirmado!</h2>
        <p className="mt-2 text-sm text-slate-500">Seu pedido <strong className="text-slate-700">#{confirmation.order_number}</strong> foi recebido com sucesso.</p>
        {confirmation.estimated_delivery_time && <p className="mt-1 text-sm text-slate-500">Tempo estimado: {confirmation.estimated_delivery_time}</p>}
        <div className="mt-5 w-full max-w-xs rounded-xl border border-slate-100 bg-slate-50 p-4 text-left">
          <div className="flex justify-between text-sm"><span className="text-slate-500">Total</span><strong className="text-slate-800">{money.format(confirmation.total)}</strong></div>
        </div>
        {store?.whatsapp_number && (
          <a href={`https://wa.me/55${store.whatsapp_number.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá! Acabei de fazer o pedido #${confirmation.order_number}.`)}`} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-white font-bold text-sm" style={{ background: "#22c55e" }}>
            <MessageCircle className="h-4 w-4" /> Acompanhar no WhatsApp
          </a>
        )}
        <button onClick={onBack} className="mt-4 text-sm font-semibold text-slate-500 hover:text-slate-700">Voltar ao cardápio</button>
      </div>
    );
  }

  return (
    <div>
      {/* Stepper */}
      <div className="flex items-center gap-2 mb-5">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex-1">
            <div className={`h-1.5 rounded-full transition ${step >= s ? "" : "bg-slate-200"}`} style={step >= s ? { background: primaryColor } : {}} />
          </div>
        ))}
      </div>

      {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600">{error}</div>}

      {/* Step 1: Customer info */}
      {step === 1 && (
        <div className="space-y-4">
          <h3 className="font-bold text-slate-800">Seus dados</h3>
          <div>
            <label className="text-xs font-semibold text-slate-500">Nome completo</label>
            <div className="relative mt-1">
              <User className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input value={form.customer_name} onChange={(e) => update("customer_name", e.target.value)} placeholder="Digite seu nome" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-cyan-400" />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Telefone / WhatsApp</label>
            <div className="relative mt-1">
              <Phone className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input inputMode="tel" value={form.customer_phone} onChange={(e) => update("customer_phone", e.target.value)} placeholder="(00) 00000-0000" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-cyan-400" />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Modalidade</label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {store?.accept_delivery !== false && (
                <button type="button" onClick={() => update("fulfillment_type", "delivery")} className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-sm font-semibold transition ${form.fulfillment_type === "delivery" ? "border-transparent text-white" : "border-slate-200 text-slate-600"}`} style={form.fulfillment_type === "delivery" ? { background: primaryColor } : {}}>
                  <Truck className="h-4 w-4" /> Entrega
                </button>
              )}
              {store?.accept_pickup !== false && (
                <button type="button" onClick={() => update("fulfillment_type", "pickup")} className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-sm font-semibold transition ${form.fulfillment_type === "pickup" ? "border-transparent text-white" : "border-slate-200 text-slate-600"}`} style={form.fulfillment_type === "pickup" ? { background: primaryColor } : {}}>
                  <Store className="h-4 w-4" /> Retirada
                </button>
              )}
            </div>
          </div>
          <button disabled={!canProceedStep1} onClick={() => setStep(2)} className="w-full rounded-xl py-3 text-white font-bold text-sm disabled:opacity-40" style={{ background: primaryColor }}>Continuar</button>
        </div>
      )}

      {/* Step 2: Address + payment */}
      {step === 2 && (
        <div className="space-y-4">
          <h3 className="font-bold text-slate-800">{form.fulfillment_type === "delivery" ? "Endereço de entrega" : "Retirada na loja"}</h3>
          {form.fulfillment_type === "delivery" ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-500">Rua / Avenida</label>
                  <input value={form.address_street} onChange={(e) => update("address_street", e.target.value)} placeholder="Nome da rua" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500">Número</label>
                  <input value={form.address_number} onChange={(e) => update("address_number", e.target.value)} placeholder="Nº" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Bairro</label>
                <input value={form.address_district} onChange={(e) => update("address_district", e.target.value)} placeholder="Nome do bairro" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs font-semibold text-slate-500">Cidade</label>
                  <input value={form.address_city} onChange={(e) => update("address_city", e.target.value)} placeholder="Cidade" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500">CEP</label>
                  <input inputMode="numeric" value={form.address_postal_code} onChange={(e) => update("address_postal_code", e.target.value)} placeholder="00000-000" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Complemento / Referência</label>
                <input value={form.address_reference} onChange={(e) => update("address_reference", e.target.value)} placeholder="Apto, bloco, ponto de referência..." className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm text-slate-600">
              <p className="font-semibold text-slate-700">{store?.display_name}</p>
              {store?.address_street && <p className="mt-1">{store.address_street}, {store?.address_number}</p>}
              {store?.address_district && <p>{store.address_district} — {store?.address_city}</p>}
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-500">Forma de pagamento</label>
            <select value={form.payment_method} onChange={(e) => update("payment_method", e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400">
              <option value="PIX">PIX</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Cartão de crédito">Cartão de crédito</option>
              <option value="Cartão de débito">Cartão de débito</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Observações (opcional)</label>
            <textarea value={form.notes} onChange={(e) => update("notes", e.target.value)} placeholder="Alguma observação para a loja?" rows={2} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-400" />
          </div>

          <div className="flex gap-2">
            <button onClick={() => setStep(1)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600"><ArrowLeft className="h-4 w-4" /></button>
            <button disabled={!canProceedStep2} onClick={() => setStep(3)} className="flex-1 rounded-xl py-3 text-white font-bold text-sm disabled:opacity-40" style={{ background: primaryColor }}>Revisar pedido</button>
          </div>
        </div>
      )}

      {/* Step 3: Review */}
      {step === 3 && (
        <div className="space-y-4">
          <h3 className="font-bold text-slate-800">Revise seu pedido</h3>

          <div className="rounded-xl border border-slate-100 bg-white p-4 space-y-2">
            {cart.map((item) => (
              <div key={item.id} className="flex justify-between text-sm">
                <span className="text-slate-600">{item.quantity}× {item.name}</span>
                <strong className="text-slate-800">{money.format(item.price * item.quantity)}</strong>
              </div>
            ))}
            <div className="border-t border-slate-100 pt-2 space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span className="text-slate-700">{money.format(cartTotal)}</span></div>
              {form.fulfillment_type === "delivery" && <div className="flex justify-between"><span className="text-slate-500">Taxa de entrega</span><span className="text-slate-700">{money.format(deliveryFee)}</span></div>}
              <div className="flex justify-between pt-1"><strong className="text-slate-800">Total</strong><strong className="text-slate-800">{money.format(grandTotal)}</strong></div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm space-y-1">
            <p><span className="text-slate-500">Nome:</span> <strong className="text-slate-700">{form.customer_name}</strong></p>
            <p><span className="text-slate-500">Telefone:</span> <strong className="text-slate-700">{form.customer_phone}</strong></p>
            <p><span className="text-slate-500">Modalidade:</span> <strong className="text-slate-700">{form.fulfillment_type === "delivery" ? "Entrega" : "Retirada"}</strong></p>
            {form.fulfillment_type === "delivery" && form.address_street && (
              <p className="text-slate-500">{form.address_street}, {form.address_number} — {form.address_district}</p>
            )}
            <p><span className="text-slate-500">Pagamento:</span> <strong className="text-slate-700">{form.payment_method}</strong></p>
          </div>

          <div className="flex gap-2">
            <button onClick={() => setStep(2)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600"><ArrowLeft className="h-4 w-4" /></button>
            <button disabled={submitting} onClick={submit} className="flex-1 rounded-xl py-3 text-white font-bold text-sm disabled:opacity-50" style={{ background: primaryColor }}>
              {submitting ? (<><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Enviando...</>) : `Confirmar pedido — ${money.format(grandTotal)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
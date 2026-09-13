import { Activity, CheckCircle2, Clock3, FileJson, RefreshCw, ChevronRight } from "lucide-react";
import IntegrationSetup from "@/components/delivery/IntegrationSetup";

export function createIntegrationPanel(ctx) {
  const { data, selectedOrganization, availableTenants, currentUser, connected, lastEvent, dataQuery, dataAudit, integrationUpdating, setIntegrationUpdating, base44, queryClientInstance, toast, ProductFact, Empty, safeDate, copyText } = ctx;

  const renderEvents = () => data.events.length ? (
    <div className="space-y-3">
      {data.events.slice(0, 50).map((event) => (
        <div key={event.id} className="flex flex-col gap-3 rounded-2xl border border-white/8 bg-white/[0.035] p-4 sm:flex-row sm:items-center">
          <div className={`rounded-xl p-2.5 ${event.processing_status === "error" ? "bg-rose-400/10 text-rose-300" : "bg-emerald-400/10 text-emerald-300"}`}>
            <FileJson className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-white">Pedido #{event.order_id || "sem identificação"}</p>
            <p className="truncate text-xs text-slate-500">{event.error_message || `Evento ${event.processing_status}`}</p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-sm text-slate-300">{safeDate(event.received_at)}</p>
            <p className="mt-1 text-xs uppercase tracking-wider text-slate-600">{event.processing_status}</p>
          </div>
        </div>
      ))}
    </div>
  ) : <Empty title="Nenhum evento recebido" detail="Os pedidos e mudanças de status enviados pelo InstaDelivery aparecerão aqui." />;

  const integrationCredential = (data.credentials || []).find((row) => row.active !== false) || null;
  const integrationStoreId = integrationCredential?.store_id || data.stores[0]?.instadelivery_store_id || availableTenants.find((tenant) => tenant.organization_id === selectedOrganization)?.store_id || "—";
  const endpoint = integrationCredential?.webhook_key ? `${window.location.origin}/functions/instadeliveryWebhook?key=${encodeURIComponent(integrationCredential.webhook_key)}` : "Integração ainda não provisionada";
  const mcpEndpoint = integrationCredential?.mcp_token ? `${window.location.origin}/functions/instadeliveryMcp?key=${encodeURIComponent(integrationCredential.mcp_token)}` : "Integração ainda não provisionada";
  const manageIntegration = async (action) => {
    if (integrationUpdating || !selectedOrganization || !Number(integrationStoreId)) return;
    const warnings = { rotate: "Regenerar invalida imediatamente as URLs atuais de Webhook e MCP. Você precisará atualizar as integrações externas. Continuar?", revoke: "Revogar interrompe o Webhook e o MCP desta empresa imediatamente. Continuar?" };
    if (warnings[action] && !window.confirm(warnings[action])) return;
    setIntegrationUpdating(true);
    try {
      const response = await base44.functions.invoke("manageIntegrationCredential", { action, organization_id: selectedOrganization, store_id: Number(integrationStoreId) });
      if (response?.data?.error) throw new Error(response.data.message || response.data.error);
      await queryClientInstance.invalidateQueries({ queryKey: ["flowcontrol-data", selectedOrganization] });
      toast.success(action === "revoke" ? "Credenciais revogadas." : action === "rotate" ? "Novas credenciais geradas." : "Integração provisionada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar a integração.");
    } finally { setIntegrationUpdating(false); }
  };
  const renderIntegration = () => (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
          <div className="flex items-start gap-3">
            <div className={`rounded-xl p-2.5 ${connected ? "bg-emerald-400/10 text-emerald-300" : "bg-amber-400/10 text-amber-300"}`}>
              {connected ? <CheckCircle2 className="h-5 w-5" /> : <Clock3 className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-white">Status da integração</h2>
              <p className="mt-1 text-sm text-slate-500">{connected ? "Webhook de produção conectado" : "Aguardando o primeiro evento"}</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <ProductFact label="Negócio" value={integrationStoreId} />
            <ProductFact label="Processados" value={data.events.filter((event) => event.processing_status === "processed").length} tone="cyan" />
            <ProductFact label="Erros" value={data.events.filter((event) => event.processing_status === "error").length} tone={data.events.some((event) => event.processing_status === "error") ? "violet" : "default"} />
          </div>
          <p className="mt-4 text-xs text-slate-500">{lastEvent ? `Último evento recebido em ${safeDate(lastEvent.received_at)}` : "Nenhum evento recebido até agora."}</p>
        </div>

        <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.06] p-5">
          <div className="flex gap-3">
            <RefreshCw className={`mt-0.5 h-5 w-5 shrink-0 text-cyan-300 ${dataQuery.isFetching ? "animate-spin" : ""}`} />
            <div>
              <h2 className="font-semibold text-white">Atualização automática</h2>
              <p className="mt-1 text-sm leading-6 text-slate-400">Quando o webhook grava um pedido, o painel atualiza sozinho. O tempo real é priorizado e a conferência automática usa uma frequência adequada para cada tela.</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/15 p-3 text-xs"><span className="text-slate-500">Estado atual</span><strong className={dataQuery.isFetching ? "text-amber-300" : "text-emerald-300"}>{dataQuery.isFetching ? "Sincronizando" : "Dados atualizados"}</strong></div>
        </div>
      </div>

      <IntegrationSetup
        isAdmin={currentUser?.role === "admin"}
        credential={integrationCredential}
        integrationUpdating={integrationUpdating}
        manageIntegration={manageIntegration}
        integrationStoreId={integrationStoreId}
        organizationId={selectedOrganization}
        endpoint={endpoint}
        mcpEndpoint={mcpEndpoint}
        copyText={copyText}
      />

      <details className="rounded-2xl border border-white/8 bg-white/[0.03] p-4 sm:p-5">
        <summary className="cursor-pointer list-none"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-white">Diagnóstico e conferência</h2><p className="mt-1 text-sm text-slate-500">Informações técnicas para verificar a integridade dos dados.</p></div><ChevronRight className="h-4 w-4 text-slate-500" /></div></summary>
        <div className="mt-5"><div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="font-semibold text-white">Conferência dos dados</h2><p className="mt-1 text-sm text-slate-500">O painel compara o que foi salvo com o último payload de cada pedido antes de somar.</p></div>
          <span className="text-xs text-slate-500">{dataAudit.orders} pedido(s) reais auditados</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <ProductFact label="Itens x venda" value={`${dataAudit.itemMatched}/${dataAudit.itemChecked}`} tone={dataAudit.itemMismatchOrders.length ? "violet" : "cyan"} />
          <ProductFact label="Pagamento x venda" value={`${dataAudit.paymentMatched}/${dataAudit.paymentChecked}`} tone={dataAudit.paymentMismatchOrders.length ? "violet" : "cyan"} />
          <ProductFact label="Atualização pendente" value={dataAudit.needsUpdateStatus} tone={dataAudit.needsUpdateStatus ? "violet" : "cyan"} />
          <ProductFact label="Registros antigos ignorados" value={dataAudit.ignoredStaleItems + dataAudit.ignoredStalePayments} tone={dataAudit.ignoredStaleItems + dataAudit.ignoredStalePayments ? "violet" : "cyan"} />
        </div>
        {(dataAudit.itemMismatchOrders.length > 0 || dataAudit.paymentMismatchOrders.length > 0) && <p className="mt-3 text-xs leading-5 text-amber-200/70">Há pedido(s) em que o valor do último payload não fecha com os registros normalizados. Eles continuam visíveis, mas ficam sinalizados para conferência em vez de serem tratados como matemática confiável.</p>}
        {(dataAudit.ignoredStaleItems > 0 || dataAudit.ignoredStalePayments > 0) && <p className="mt-2 text-xs leading-5 text-slate-500">Foram ignorados {dataAudit.ignoredStaleItems} item(ns) e {dataAudit.ignoredStalePayments} pagamento(s) de índices que não existem mais no último payload. Eles não entram nos totais.</p>}
        </div>
      </details>

      <details className="overflow-hidden rounded-2xl border border-white/8 bg-white/[0.025]">
        <summary className="cursor-pointer list-none p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3"><div className="rounded-xl bg-violet-400/10 p-2.5 text-violet-300"><Activity className="h-5 w-5" /></div><div className="min-w-0"><h2 className="font-semibold text-white">Histórico de eventos</h2><p className="mt-0.5 truncate text-xs text-slate-500">Abra para consultar os registros recebidos do InstaDelivery</p></div></div>
            <span className="shrink-0 text-xs text-slate-500">{data.events.length}</span>
          </div>
        </summary>
        <div className="border-t border-white/8 p-4 sm:p-5">{renderEvents()}</div>
      </details>
    </div>
  );


  return { renderIntegration };
}

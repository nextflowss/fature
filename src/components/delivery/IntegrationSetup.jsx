import { ChevronRight, Copy, Database, PlugZap } from "lucide-react";

function Step({ number, title, children }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.035] p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-300 to-fuchsia-400 text-sm font-black text-slate-950">{number}</span>
        <h3 className="font-semibold text-white">{title}</h3>
      </div>
      <div className="pl-11">{children}</div>
    </div>
  );
}

function CodeRow({ label, value, onCopy = null }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-black/20 px-3 py-2">
      <span className="text-cyan-300">{label}</span><span className="text-slate-600">=</span>
      <span className="min-w-0 flex-1 truncate">{value}</span>
      {onCopy && <button onClick={() => onCopy(value)} className="text-slate-500 hover:text-white"><Copy className="h-3.5 w-3.5" /></button>}
    </div>
  );
}

export default function IntegrationSetup({
  isAdmin,
  credential,
  integrationUpdating,
  manageIntegration,
  integrationStoreId,
  organizationId,
  endpoint,
  mcpEndpoint,
  copyText,
}) {
  const hasCredential = Boolean(credential);
  const hasStore = Number.isFinite(Number(integrationStoreId)) && Number(integrationStoreId) > 0;
  return (
    <>
      {isAdmin && (
        <section className="rounded-2xl border border-white/8 bg-white/[0.03] p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Credenciais da empresa</p>
              <h2 className="mt-1 font-semibold text-white">Gerenciar acesso da integração</h2>
              <p className="mt-1 text-sm text-slate-500">Cada empresa possui chaves próprias. Regenerar ou revogar afeta somente a empresa selecionada.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasCredential ? <>
                <button disabled={integrationUpdating} onClick={() => manageIntegration("rotate")} className="rounded-xl border border-amber-400/20 bg-amber-400/[0.08] px-4 py-2.5 text-sm font-semibold text-amber-200 disabled:opacity-50">{integrationUpdating ? "Atualizando..." : "Regenerar chaves"}</button>
                <button disabled={integrationUpdating} onClick={() => manageIntegration("revoke")} className="rounded-xl border border-rose-400/20 bg-rose-400/[0.08] px-4 py-2.5 text-sm font-semibold text-rose-200 disabled:opacity-50">Revogar</button>
              </> : (
                <button disabled={integrationUpdating || !hasStore} onClick={() => manageIntegration("provision")} className="rounded-xl bg-emerald-300 px-4 py-2.5 text-sm font-bold text-black disabled:opacity-40">{integrationUpdating ? "Gerando..." : "Gerar integração"}</button>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.055] p-5">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-cyan-400/10 p-2.5 text-cyan-300"><Database className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-wider text-cyan-300">Entrada de dados</p><h2 className="mt-1 font-bold text-white">Receber dados do InstaDelivery</h2><p className="mt-1 text-sm leading-6 text-slate-400">O Webhook é o endereço que você cadastra no InstaDelivery. É por ele que pedidos, pagamentos e mudanças de status chegam ao Next Delivery.</p></div></div>
          <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3"><p className="text-[11px] font-semibold text-slate-500">URL DO WEBHOOK · EXCLUSIVA DESTA EMPRESA</p><div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all text-xs text-cyan-200">{endpoint}</code><button disabled={!credential?.webhook_key} onClick={() => credential?.webhook_key && copyText(endpoint)} className="shrink-0 rounded-lg bg-cyan-300 px-3 py-2 text-xs font-bold text-black disabled:opacity-40"><Copy className="mr-1 inline h-3.5 w-3.5" />Copiar</button></div></div>
          <p className="mt-3 text-xs leading-5 text-slate-500">No InstaDelivery, cole este endereço no campo de URL do webhook do parceiro.</p>
        </section>
        <section className="rounded-2xl border border-fuchsia-400/20 bg-fuchsia-400/[0.055] p-5">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-fuchsia-400/10 p-2.5 text-fuchsia-300"><PlugZap className="h-5 w-5" /></div><div><p className="text-xs font-bold uppercase tracking-wider text-fuchsia-300">IA e automações</p><h2 className="mt-1 font-bold text-white">Conectar ao GPT, Claude ou n8n</h2><p className="mt-1 text-sm leading-6 text-slate-400">O MCP permite que uma IA consulte a operação: vendas, pedidos, clientes, produtos e formas de pagamento.</p></div></div>
          <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3"><p className="text-[11px] font-semibold text-slate-500">ENDEREÇO MCP · EXCLUSIVO DESTA EMPRESA</p><div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all text-xs text-fuchsia-200">{mcpEndpoint}</code><button disabled={!credential?.mcp_token} onClick={() => credential?.mcp_token && copyText(mcpEndpoint)} className="shrink-0 rounded-lg bg-fuchsia-300 px-3 py-2 text-xs font-bold text-black disabled:opacity-40"><Copy className="mr-1 inline h-3.5 w-3.5" />Copiar</button></div></div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Use esta conexão em agentes compatíveis com MCP. O WhatsApp poderá consumir a mesma inteligência através do n8n.</p>
        </section>
      </div>

      <details className="rounded-2xl border border-white/8 bg-white/[0.025] p-4 sm:p-5">
        <summary className="cursor-pointer list-none"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-white">Configuração técnica</h2><p className="mt-1 text-sm text-slate-500">Identificação da empresa, Webhook individual e MCP individual.</p></div><ChevronRight className="h-4 w-4 text-slate-500" /></div></summary>
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <Step number="1" title="Identificação da empresa">
            <div className="mt-3 space-y-2 font-mono text-xs text-slate-300">
              <CodeRow label="ORGANIZATION_ID" value={organizationId || "Não definido"} onCopy={organizationId ? copyText : null} />
              <CodeRow label="INSTADELIVERY_STORE_ID" value={String(integrationStoreId || "Não definido")} onCopy={hasStore ? copyText : null} />
              <CodeRow label="WEBHOOK_KEY" value={hasCredential ? "Credencial individual ativa" : "Ainda não provisionada"} />
              <CodeRow label="MCP_TOKEN" value={hasCredential ? "Credencial individual ativa" : "Ainda não provisionada"} />
            </div>
          </Step>
          <Step number="2" title="URL do webhook">
            <p className="mt-2 text-sm leading-6 text-slate-400">No InstaDelivery, abra Configurações → Integrações e cole a URL exclusiva desta empresa no campo principal.</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3"><code className="min-w-0 flex-1 break-all text-xs text-cyan-200">{endpoint}</code><button disabled={!credential?.webhook_key} aria-label="Copiar URL do webhook" onClick={() => credential?.webhook_key && copyText(endpoint)} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><Copy className="h-4 w-4" /></button></div>
          </Step>
          <Step number="3" title="Recebimento em produção">
            <p className="mt-2 text-sm leading-6 text-slate-400">Depois de salvar no InstaDelivery, pedidos e mudanças de status entram pelo Webhook da empresa e aparecem automaticamente no painel.</p>
          </Step>
          <Step number="4" title="URL do MCP">
            <p className="mt-2 text-sm leading-6 text-slate-400">Use o endereço exclusivo desta empresa em agentes compatíveis com MCP.</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3"><code className="min-w-0 flex-1 break-all text-xs text-fuchsia-200">{mcpEndpoint}</code><button disabled={!credential?.mcp_token} aria-label="Copiar URL do MCP" onClick={() => credential?.mcp_token && copyText(mcpEndpoint)} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-40"><Copy className="h-4 w-4" /></button></div>
          </Step>
        </div>
      </details>
    </>
  );
}

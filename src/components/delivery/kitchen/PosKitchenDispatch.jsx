import useKitchenActions from '@/components/delivery/kitchen/useKitchenActions';

export default function PosKitchenDispatch({ sale, organization, currentUser, onSent }) {
  const actions = useKitchenActions(organization);
  if (!sale?.kitchen_dispatch_pending || sale.organization_id !== organization) return null;
  const send = async () => {
    const ok = await actions.act({ key: `pos:${sale.id}`, recordId: sale.id, source: 'pos', status: 'pending' });
    if (ok) onSent(sale.id);
  };
  return <div className="dark rounded-xl border border-border bg-card p-4 text-card-foreground">
    <p className="text-sm font-semibold">{sale.table_label || `Venda #${String(sale.id).slice(-6).toUpperCase()}`} · envio pendente</p>
    <p className="mt-1 text-xs text-muted-foreground">Envie os itens já salvos. Em novos envios, apenas as quantidades adicionais entram na fila.</p>
    {currentUser?.role === 'admin' ? <button disabled={Boolean(actions.busy)} onClick={send} className="mt-3 rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">{actions.busy ? 'Enviando...' : 'Enviar itens salvos à cozinha'}</button> : <p className="mt-2 text-xs text-muted-foreground">Um administrador deve enviar pela tela Cozinha.</p>}
    {actions.error && <p role="alert" className="mt-2 text-sm text-destructive">{actions.error}</p>}
  </div>;
}
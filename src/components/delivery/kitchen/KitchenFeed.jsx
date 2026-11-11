import useKitchenFeed from '@/components/delivery/kitchen/useKitchenFeed';
import KitchenTicket from '@/components/delivery/kitchen/KitchenTicket';
import { kitchenCards } from '@/components/delivery/kitchen/kitchenModel';

export default function KitchenFeed({ organization, source, stage, channel, now, canOperate, busy, onAction }) {
  const query = useKitchenFeed(organization, source, stage, channel);
  if (!query.enabled) return null;
  const cards = (query.data?.pages || []).flatMap((page) => (page.items || []).flatMap((record) => kitchenCards(record, source, stage)));
  return <section className="min-w-0 space-y-3">
    <h3 className="text-sm font-semibold">{source === 'native' ? 'Cardápio online · delivery e retirada' : 'PDV · balcão e mesas'}</h3>
    {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Carregando pedidos...</p>}
    {query.isError && <div role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">Não foi possível atualizar esta fila. <button onClick={() => query.refetch()} className="underline">Tentar novamente</button></div>}
    {!query.isLoading && !query.isError && !cards.length && <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Nenhum pedido nesta etapa.</p>}
    <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">{cards.map((ticket) => <KitchenTicket key={ticket.key} ticket={ticket} now={now} canOperate={canOperate} busy={Boolean(busy)} onAction={onAction} />)}</div>
    {query.hasNextPage && <button disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()} className="rounded-lg border border-border px-4 py-2 text-xs disabled:opacity-50">{query.isFetchingNextPage ? 'Carregando...' : 'Carregar mais pedidos'}</button>}
  </section>;
}
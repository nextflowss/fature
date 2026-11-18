import { kitchenAction, kitchenChannels } from '@/components/delivery/kitchen/kitchenModel';

export default function KitchenTicket({ ticket, now, canOperate, busy, onAction }) {
  const elapsed = Math.max(0, Math.floor(((ticket.status === 'completed' ? new Date(ticket.finishedAt || ticket.at).getTime() : now) - new Date(ticket.at).getTime()) / 60000));
  return <article className="min-w-0 rounded-xl border border-border bg-card p-4 text-card-foreground">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0"><p className="font-mono text-xs text-muted-foreground">{ticket.ticketNumber ? `Senha ${ticket.ticketNumber} · ` : ""}#{ticket.number}{ticket.batchNumber ? ` · Envio ${ticket.batchNumber}` : ''}</p><h3 className="mt-1 break-words font-semibold">{ticket.title}</h3></div>
      <span className="rounded-md bg-secondary px-2 py-1 text-xs">{kitchenChannels[ticket.channel]}</span>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">{ticket.source === 'native' ? 'Cardápio online' : 'PDV'} · {Number.isFinite(elapsed) ? `${elapsed} min ${ticket.status === 'completed' ? 'até finalizar' : 'desde a entrada'}` : 'Horário não informado'}</p>
    <ul className="my-3 space-y-2 border-y border-border py-3 text-sm">{ticket.items.map((item, index) => <li key={index} className="break-words"><strong>{item.quantity}×</strong> {item.name}{(item.selected_complements || []).map((group, index) => <p key={index} className="pl-4 text-xs text-muted-foreground">{group.group_name}: {(group.options || []).map(o => o.name).join(", ")}</p>)}{item.notes && <p className="text-xs text-muted-foreground">{item.notes}</p>}</li>)}</ul>
    {ticket.notes && <p className="mb-3 whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-sm"><strong>Observações:</strong> {ticket.notes}</p>}
    {ticket.status === 'pending' && <p className="mb-3 text-xs text-muted-foreground">Envie apenas os itens adicionais ainda não enviados. Alterar a comanda não cancela preparos anteriores.</p>}
    {kitchenAction[ticket.status] && canOperate && <button disabled={busy} onClick={() => onAction(ticket)} className="w-full rounded-lg bg-primary px-3 py-3 text-xs font-bold text-primary-foreground disabled:opacity-50">{busy ? 'Salvando...' : (ticket.source === 'native' && ticket.status === 'ready' && ticket.channel === 'delivery' ? 'Saiu para entrega' : kitchenAction[ticket.status])}</button>}
  </article>;
}
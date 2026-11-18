export const kitchenStages = [
  { value: 'received', label: 'Na fila' },
  { value: 'preparing', label: 'Em preparo' },
  { value: 'ready', label: 'Prontos' },
  { value: 'out_for_delivery', label: 'Saiu para entrega' },
  { value: 'completed', label: 'Entregues / servidos' },
  { value: 'pending', label: 'PDV: a enviar' },
];
export const kitchenChannels = { all: 'Todas as modalidades', delivery: 'Delivery', pickup: 'Retirada', counter: 'Balcão', table: 'Mesa' };
export const kitchenAction = { received: 'Iniciar preparo', preparing: 'Marcar pronto', ready: 'Entregue / servido', out_for_delivery: 'Marcar entregue', pending: 'Enviar itens salvos' };
export function kitchenCards(record, source, stage) {
  const base = { source, recordId: record.id, channel: source === 'native' ? record.fulfillment_type : (record.fulfillment_type || record.sale_type), title: record.table_label || record.customer_name || 'Balcão', number: String(record.id).slice(-6).toUpperCase(), ticketNumber: source==="native" && Number.isSafeInteger(record.ticket_number) && record.ticket_number>0 ? record.ticket_number : null };
  if (source === 'native' || stage === 'pending') return [{ ...base, key: `${source}:${record.id}`, status: source === 'native' ? record.status : 'pending', items: record.items || [], notes: record.notes, at: record.created_date }];
  return (record.kitchen_batches || []).flatMap((batch, index) => batch.status === stage ? [{ ...base, key: `pos:${record.id}:${batch.id}`, batchId: batch.id, batchNumber: index + 1, status: batch.status, items: batch.items || [], notes: batch.notes, at: batch.sent_at, finishedAt: batch.updated_at }] : []);
}
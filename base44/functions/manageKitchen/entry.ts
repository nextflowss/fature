import { createClientFromRequest } from 'npm:@base44/sdk@0.8.59';
import { nextNativeStatus } from './nativeTransition.mjs';
import {requireTenantPermissions} from './requireTenantPermissions.mjs';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => e.status === 401 ? null : Promise.reject(e));
    if (!user) return Response.json({ error: 'Entre na sua conta.' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { action, source, id, organization_id: org, batch_id: batchId, expected_status: expected } = body;
    if (!['dispatch', 'advance'].includes(action) || !['pos', 'native'].includes(source) || typeof id !== 'string' || !id || id.length > 100 || typeof org !== 'string' || !org || org.length > 100 || (action === 'dispatch' && source !== 'pos')) {
      return Response.json({ error: 'Operação de cozinha inválida.' }, { status: 400 });
    }
    if(!(await requireTenantPermissions(base44,user,org,['can_operate_kitchen'])))return Response.json({error:'Sua função não permite movimentar pedidos.'},{status:403});
    const entity = source === 'pos' ? base44.asServiceRole.entities.PosSale : base44.asServiceRole.entities.NativeOrder;
    const result = await entity.filter({ id, organization_id: org }, { limit: 1 });
    const record = result.items?.[0];
    if (!record) return Response.json({ error: 'Pedido não encontrado nesta empresa.' }, { status: 404 });
    if (record.status === 'cancelled') return Response.json({ error: 'Pedido cancelado.' }, { status: 409 });
    const query = { id, organization_id: org, updated_date: record.updated_date,
      ...(source === 'pos' ? { kitchen_revision: record.kitchen_revision === undefined ? { $exists: false } : record.kitchen_revision } : { status: expected }),
    };
    const nextStatus = { received: 'preparing', preparing: 'ready', ready: 'completed', out_for_delivery: 'completed' };
    const now = new Date().toISOString();
    let patch;
    if (source === 'native') {
      if (!nextStatus[expected]) return Response.json({ error: 'Etapa inválida.' }, { status: 400 });
      if (record.status !== expected) return Response.json({ error: 'O pedido mudou. Atualize a fila.' }, { status: 409 });
      const next = nextNativeStatus(expected, record.fulfillment_type);
      if (!next) return Response.json({ error: 'Transição de preparo inválida.' }, { status: 400 });
      patch = { status: next,
        ...(next === 'preparing' ? { prep_started_at: now } : {}),
        ...(next === 'ready' ? { ready_at: now } : {}),
        ...(next === 'out_for_delivery' ? { dispatched_at: now } : {}),
        ...(next === 'completed' ? { completed_at: now } : {}),
      };
    } else {
      const batches = Array.isArray(record.kitchen_batches) ? record.kitchen_batches : [];
      if (action === 'dispatch') {
        const items = record.items || [];
        if (!items.length || items.length > 100 || batches.length >= 200) return Response.json({ error: 'Envio vazio ou limite de itens/envios atingido.' }, { status: 400 });
        const sent = new Map();
        for (const batch of batches) for (const item of batch.items || []) {
          const key = String(item.line_key || item.product_id);
          sent.set(key, (sent.get(key) || 0) + Number(item.quantity));
        }
        const current = new Map();
        for (const item of items) {
          if (!item.product_id || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) return Response.json({ error: 'Quantidade inválida nos itens salvos.' }, { status: 400 });
          const key = String(item.line_key || item.product_id);
          if (key.length > 2000) return Response.json({ error: 'Identificador de item muito longo.' }, { status: 400 });
          const prior = current.get(key);
          current.set(key, {
            product_id: item.product_id, line_key: item.line_key || undefined,
            name: String(item.name || '').slice(0, 200), quantity: Number(prior?.quantity || 0) + item.quantity,
            notes: String(item.notes || '').slice(0, 300),
            selected_complements: Array.isArray(item.selected_complements) ? item.selected_complements.slice(0, 20) : [],
          });
        }
        for (const [key, quantity] of sent) {
          if ((current.get(key)?.quantity || 0) < quantity) return Response.json({ error: 'Há itens já enviados que foram reduzidos na comanda. Restaure as quantidades antes de enviar novos itens; o preparo anterior não foi cancelado.' }, { status: 409 });
        }
        const additions = [...current.values()].map((item) => ({ ...item, quantity: item.quantity - (sent.get(String(item.line_key || item.product_id)) || 0) })).filter((item) => item.quantity > 0);
        const nextBatches = additions.length ? [...batches, { id: crypto.randomUUID(), status: 'received', sent_at: now, updated_at: now, items: additions, notes: String(record.notes || '').slice(0, 2000) }] : batches;
        patch = { kitchen_batches: nextBatches, kitchen_dispatch_pending: false, kitchen_revision: Number(record.kitchen_revision || 0) + 1 };
      } else {
        if (typeof batchId !== 'string' || !nextStatus[expected]) return Response.json({ error: 'Envio ou etapa inválida.' }, { status: 400 });
        const batch = batches.find((item) => item.id === batchId);
        if (!batch) return Response.json({ error: 'Envio não encontrado.' }, { status: 404 });
        if (batch.status !== expected) return Response.json({ error: 'O preparo mudou. Atualize a fila.' }, { status: 409 });
        patch = { kitchen_batches: batches.map((item) => item.id === batchId ? { ...item, status: nextStatus[expected], updated_at: now } : item), kitchen_revision: Number(record.kitchen_revision || 0) + 1 };
      }
    }
    const updated = await entity.updateMany(query, { $set: patch });
    if (updated.updated !== 1) return Response.json({ error: 'Outra pessoa alterou este pedido. Atualize e tente novamente.' }, { status: 409 });
    // Entity-update workflows may not fire for service-role updates. Notify
    // directly after the persisted CAS transition; the notification handler
    // still verifies tenant, status and atomically claims the send once.
    // A WhatsApp failure must never roll back or repeat the kitchen transition.
    let notification_status;
    if (source === 'native' && ['preparing','ready','out_for_delivery'].includes(patch?.status) && record.status !== patch.status) {
      try {
        const notice = await base44.functions.invoke('nexWhatsAppCommerce', {
          action:'order_status_notification',organization_id:org,order_id:id,expected_status:patch.status
        });
        const outcome=notice?.data||notice;
        notification_status=outcome?.sent===true?'sent':outcome?.skipped===true?'skipped':'failed';
      } catch(err) {
        notification_status='failed';
        console.warn('native_order_status_notification_failed',String(err?.name||'SEND_ERROR').slice(0,40));
      }
    }
    return Response.json({ ok: true, ...(notification_status?{notification_status}:{}), ...(patch?.status?{status:patch.status}:{}) });
  } catch (error) {
    console.error('manageKitchen failed', error);
    return Response.json({ error: 'Não foi possível atualizar a cozinha.' }, { status: 500 });
  }
}
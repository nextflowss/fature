import { createClientFromRequest } from "npm:@base44/sdk@0.8.46";

class WebhookError extends Error {
  constructor(public status: number, message: string, public code: string) {
    super(message);
  }
}

const clean = (value: unknown, max = 1000) => String(value ?? "").trim().slice(0, max);
const numeric = (value: unknown, fallback = 0) => {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
};
const integer = (value: unknown, fallback = 0) => Math.trunc(numeric(value, fallback));
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const phone = (value: unknown) => clean(value, 30).replace(/\D/g, "");
const statusLabel = (status: number) => ({
  1: "Recebido",
  2: "Aceito / em preparação",
  3: "Pronto",
  4: "Cancelado",
}[status] || `Status ${status}`);

const stateRank: Record<string, number> = {
  received: 1,
  preparing: 2,
  ready: 3,
  out_for_delivery: 4,
  completed: 5,
  cancelled: 6,
  awaiting_confirmation: 0,
};

function operationalFromSource(status: number, sourceOccurrence: number) {
  if (status === 1) return { state: "received", label: "Recebido", confidence: "confirmed", reason: "status 1 recebido do webhook" };
  if (status === 2) return { state: "preparing", label: "Aceito / em preparação", confidence: "confirmed", reason: "status 2 recebido do webhook" };
  if (status === 3) return {
    state: "ready",
    label: "Pronto",
    confidence: "confirmed",
    reason: sourceOccurrence > 1
      ? `status 3 recebido novamente (${sourceOccurrence}ª ocorrência); Pronto permanece o estado final do Next Delivery`
      : "status 3 recebido do webhook; Pronto é o estado final do Next Delivery",
  };
  if (status === 4) return { state: "cancelled", label: "Cancelado", confidence: "confirmed", reason: "status 4 recebido do webhook" };
  return { state: "awaiting_confirmation", label: `Status ${status}`, confidence: "uncertain", reason: "código de status ainda não mapeado" };
}

function isoDate(value: unknown) {
  const raw = clean(value, 80);
  if (!raw) return new Date().toISOString();
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized) ? normalized : `${normalized}-03:00`;
  const parsed = new Date(zoned);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function safeHeaders(headers: Headers) {
  const output: Record<string, string> = {};
  for (const key of ["content-type", "user-agent", "x-forwarded-for", "x-real-ip", "x-request-id"]) {
    const value = headers.get(key);
    if (value) output[key] = value.slice(0, 1000);
  }
  return output;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function upsert(entity: any, query: Record<string, unknown>, data: Record<string, unknown>) {
  const rows = await entity.filter(query, "-created_date", 2).catch(() => []);
  const current = Array.isArray(rows) ? rows[0] : null;
  return current?.id ? entity.update(String(current.id), data) : entity.create(data);
}

async function removeStaleIndexedRows(entity: any, query: Record<string, unknown>, indexField: string, validLength: number) {
  const rows = await entity.filter(query, "-created_date", 500).catch(() => []);
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    const index = integer(row?.[indexField], -1);
    if (index >= validLength && row?.id) await entity.delete(String(row.id));
  }
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return diff === 0;
}

async function resolveConfiguration(entities: any, suppliedSecret: string) {
  if (!suppliedSecret) throw new WebhookError(401, "Webhook não autorizado.", "INVALID_WEBHOOK_SECRET");
  const credentials = await entities.IntegrationCredential.filter({ webhook_key: suppliedSecret, active: true }, "-updated_date", 2).catch(() => []);
  const credential = Array.isArray(credentials) ? credentials[0] : null;
  if (credential?.organization_id && credential?.store_id) {
    return { organizationId: clean(credential.organization_id, 120), storeId: integer(credential.store_id), mode: "tenant" };
  }

  // Compatibility bridge for the currently configured InstaDelivery webhook.
  // It remains strictly bound to the legacy organization/store and should be
  // removed after the source is updated to the per-tenant webhook URL.
  const legacyOrganizationId = clean(Deno.env.get("ORGANIZATION_ID"), 120);
  const legacyStoreId = integer(Deno.env.get("INSTADELIVERY_STORE_ID"));
  const legacySecret = clean(Deno.env.get("INSTADELIVERY_WEBHOOK_SECRET"), 500);
  if (legacyOrganizationId && legacyStoreId && legacySecret && constantTimeEqual(suppliedSecret, legacySecret)) {
    return { organizationId: legacyOrganizationId, storeId: legacyStoreId, mode: "legacy_compat" };
  }

  throw new WebhookError(401, "Webhook não autorizado.", "INVALID_WEBHOOK_SECRET");
}

async function normalizeOrder(base44: any, payload: any, event: any, receivedAt: string, organizationId: string, expectedStoreId: number, sourceOccurrence: number) {
  const entities = base44.asServiceRole.entities;
  const storeId = integer(payload?.store_id);
  const orderId = clean(payload?.order_id, 120);
  const status = integer(payload?.status);

  if (storeId !== expectedStoreId) throw new WebhookError(403, "Loja não autorizada.", "STORE_NOT_ALLOWED");
  if (!orderId) throw new WebhookError(400, "order_id é obrigatório.", "ORDER_ID_REQUIRED");

  const soldAt = isoDate(payload?.data_venda);
  const customerPhone = phone(payload?.telefone_destinatario);
  const itemCodes = array(payload?.codigo_item);
  const quantities = array(payload?.quantidade_item);
  const unitValues = array(payload?.valor_unitario_item);
  const totalValues = array(payload?.valor_total_item);
  const descriptions = array(payload?.descricao_item);
  const groups = array(payload?.grupo_item);
  const ncms = array(payload?.ncm_item);
  const externalCodes = array(payload?.codigo_externo_item);
  const paymentMethods = array(payload?.forma_pagamento);
  const paidValues = array(payload?.valor_pago);

  await upsert(entities.Store, {
    organization_id: organizationId,
    instadelivery_store_id: storeId,
  }, {
    organization_id: organizationId,
    instadelivery_store_id: storeId,
    name: clean(payload?.nome_negocio || `InstaDelivery ${storeId}`, 180),
    cnpj: clean(payload?.cadastro_nacional, 30),
    active: true,
    last_webhook_at: receivedAt,
    connection_status: "connected",
  });

  const orderQuery = { organization_id: organizationId, store_id: storeId, order_id: orderId };
  const orderRows = await entities.InstaOrder.filter(orderQuery, "-created_date", 2).catch(() => []);
  const previousOrder = Array.isArray(orderRows) ? orderRows[0] : null;

  const proposedState = operationalFromSource(status, sourceOccurrence);
  const snapshotRows = await entities.OrderStateSnapshot.filter(orderQuery, "-last_source_event_at", 2).catch(() => []);
  const currentSnapshot = Array.isArray(snapshotRows) ? snapshotRows[0] : null;
  let operational = proposedState;
  if (currentSnapshot?.operational_state === "cancelled" && proposedState.state !== "cancelled") {
    operational = {
      state: currentSnapshot.operational_state,
      label: currentSnapshot.operational_label || "Cancelado",
      confidence: currentSnapshot.confidence || "confirmed",
      reason: "estado final cancelado preservado contra regressão",
    };
  } else if (currentSnapshot && proposedState.state !== "cancelled" && (stateRank[currentSnapshot.operational_state] || 0) > (stateRank[proposedState.state] || 0)) {
    operational = {
      state: currentSnapshot.operational_state,
      label: currentSnapshot.operational_label || proposedState.label,
      confidence: currentSnapshot.confidence || proposedState.confidence,
      reason: "estado operacional mais avançado preservado contra evento regressivo",
    };
  }

  await upsert(entities.OrderStateSnapshot, orderQuery, {
    ...orderQuery,
    source_status: status,
    source_occurrence: sourceOccurrence,
    operational_state: operational.state,
    operational_label: operational.label,
    confidence: operational.confidence,
    last_source_event_at: receivedAt,
    reason: operational.reason,
  });

  const orderData = {
    ...orderQuery,
    status,
    status_label: statusLabel(status),
    origin: integer(payload?.origem),
    delivery_responsible: integer(payload?.entrega),
    marketplace_id: clean(payload?.id_marketplace, 160),
    partner_code: clean(payload?.codigo_parceiro, 160),
    sold_at: soldAt,
    sale_value: numeric(payload?.valor_venda),
    discount_value: numeric(payload?.valor_desconto),
    surcharge_value: numeric(payload?.valor_acrescimo),
    delivery_fee: numeric(payload?.valor_taxa),
    change_value: numeric(payload?.valor_troco),
    notes: clean(payload?.observacoes_venda, 3000),
    customer_name: clean(payload?.nome_destinatario, 240),
    customer_phone: customerPhone,
    customer_national_id: clean(payload?.cadastro_nacional_destinatario, 40),
    scheduled_for: clean(payload?.agendamento, 240),
    delivery_reference: clean(payload?.referencia, 500),
    city: clean(payload?.cidade, 180),
    payment_methods: paymentMethods.map((value) => clean(value, 40)),
    item_count: quantities.reduce((sum, value) => sum + numeric(value), 0),
    complements: array(payload?.complementos).slice(0, 200),
    raw_last_payload: payload,
    last_event_at: receivedAt,
  };
  if (previousOrder?.id) await entities.InstaOrder.update(String(previousOrder.id), orderData);
  else await entities.InstaOrder.create(orderData);

  const customerKey = customerPhone || clean(payload?.cadastro_nacional_destinatario, 40) || `order:${orderId}`;
  await upsert(entities.Customer, {
    organization_id: organizationId,
    store_id: storeId,
    external_key: customerKey,
  }, {
    organization_id: organizationId,
    store_id: storeId,
    external_key: customerKey,
    name: clean(payload?.nome_destinatario, 240),
    phone: customerPhone,
    national_id: clean(payload?.cadastro_nacional_destinatario, 40),
    postal_code: clean(payload?.cep_destinatario, 20),
    district: clean(payload?.bairro_destinatario, 180),
    street: clean(payload?.logradouro_destinatario, 300),
    number: clean(payload?.numero_destinatario, 40),
    complement: clean(payload?.complemento_destinatario, 300),
    city: clean(payload?.cidade, 180),
    reference: clean(payload?.referencia, 500),
    last_order_at: soldAt,
  });

  const itemLength = Math.min(Math.max(itemCodes.length, quantities.length, unitValues.length, totalValues.length, descriptions.length, groups.length, ncms.length, externalCodes.length), 500);
  await removeStaleIndexedRows(entities.OrderItem, orderQuery, "item_index", itemLength);
  for (let index = 0; index < itemLength; index += 1) {
    const data = {
      organization_id: organizationId,
      store_id: storeId,
      order_id: orderId,
      item_index: index,
      item_id: clean(itemCodes[index], 120),
      external_item_code: clean(externalCodes[index], 120),
      description: clean(descriptions[index], 500),
      group_name: clean(groups[index], 240),
      quantity: numeric(quantities[index]),
      unit_value: numeric(unitValues[index]),
      total_value: numeric(totalValues[index]),
      ncm: clean(ncms[index], 40),
    };
    if (!data.item_id && !data.description && !data.quantity) continue;
    await upsert(entities.OrderItem, {
      organization_id: organizationId, store_id: storeId, order_id: orderId, item_index: index,
    }, data);
  }

  const paymentLength = Math.min(Math.max(paymentMethods.length, paidValues.length), 20);
  await removeStaleIndexedRows(entities.OrderPayment, orderQuery, "payment_index", paymentLength);
  for (let index = 0; index < paymentLength; index += 1) {
    const data = {
      organization_id: organizationId,
      store_id: storeId,
      order_id: orderId,
      payment_index: index,
      method_code: clean(paymentMethods[index], 40),
      amount: numeric(paidValues[index]),
      change_value: numeric(payload?.valor_troco),
    };
    await upsert(entities.OrderPayment, {
      organization_id: organizationId, store_id: storeId, order_id: orderId, payment_index: index,
    }, data);
  }

  const stateChanged = !currentSnapshot || currentSnapshot.operational_state !== operational.state;
  const sourceStatusChanged = !previousOrder || integer(previousOrder.status, -9999) !== status;
  if (stateChanged || sourceStatusChanged) {
    await entities.OrderStatusHistory.create({
      organization_id: organizationId,
      store_id: storeId,
      order_id: orderId,
      status,
      status_label: operational.label,
      operational_state: operational.state,
      confidence: operational.confidence,
      source_occurrence: sourceOccurrence,
      event_at: receivedAt,
    });
  }

  await entities.WebhookEvent.update(String(event.id), {
    order_id: orderId,
    status,
    processing_status: "processed",
    processed_at: new Date().toISOString(),
    error_message: "",
  });
  return { orderId, status, operational_state: operational.state, operational_label: operational.label };
}

export async function handleRequest(req: Request) {
  if (req.method === "GET") {
    return Response.json({ ok: true, service: "Next Delivery Control", webhook: "instadelivery", accepts: "POST" });
  }
  if (req.method !== "POST") {
    return Response.json({ error: "Método não permitido." }, { status: 405, headers: { Allow: "GET, POST" } });
  }

  const base44 = createClientFromRequest(req);
  const entities = base44.asServiceRole.entities;
  let eventLog: any = null;

  try {
    const url = new URL(req.url);
    const suppliedSecret = clean(req.headers.get("x-webhook-secret") || url.searchParams.get("key"), 500);
    const { organizationId, storeId: expectedStoreId } = await resolveConfiguration(entities, suppliedSecret);

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > 1_000_000) throw new WebhookError(413, "Payload vazio ou grande demais.", "INVALID_PAYLOAD_SIZE");
    let payload: any;
    try { payload = JSON.parse(rawBody); }
    catch { throw new WebhookError(400, "JSON inválido.", "INVALID_JSON"); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new WebhookError(400, "Payload inválido.", "INVALID_PAYLOAD");
    }

    const receivedAt = new Date().toISOString();
    const receivedMs = new Date(receivedAt).getTime();
    const inboundStoreId = integer(payload?.store_id);
    const orderId = clean(payload?.order_id, 120);
    const status = integer(payload?.status);
    const idempotencyKey = await sha256(`${inboundStoreId}|${orderId}|${status}|${rawBody}`);
    const previous = await entities.WebhookEvent.filter({
      organization_id: organizationId,
      order_id: orderId,
      status,
      idempotency_key: idempotencyKey,
    }, "-received_at", 50).catch(() => []);
    const sameFingerprintEvents = Array.isArray(previous) ? previous : [];
    const latestSameFingerprint = sameFingerprintEvents[0] || null;
    const latestSameMs = latestSameFingerprint?.received_at ? new Date(latestSameFingerprint.received_at).getTime() : 0;
    const retryWindowMs = 1_200;
    const inFlightRetryWindowMs = 30_000;
    const sameFingerprintAgeMs = receivedMs - latestSameMs;
    const isInFlightRetry = Boolean(
      latestSameFingerprint
      && latestSameFingerprint.processing_status === "received"
      && Number.isFinite(latestSameMs)
      && sameFingerprintAgeMs >= 0
      && sameFingerprintAgeMs <= inFlightRetryWindowMs
    );
    const isImmediateRetry = Boolean(
      latestSameFingerprint
      && Number.isFinite(latestSameMs)
      && sameFingerprintAgeMs >= 0
      && sameFingerprintAgeMs <= retryWindowMs
      && ["processed", "duplicate"].includes(latestSameFingerprint.processing_status)
    ) || isInFlightRetry;

    if (isImmediateRetry) {
      return Response.json({ received: true, duplicate: true, retry: true, order_id: orderId });
    }

    // InstaDelivery pode emitir o mesmo status/payload novamente para uma etapa operacional posterior.
    // Colapsamos apenas retry praticamente instantâneo (ou enquanto a requisição anterior ainda processa).
    // Uma repetição idêntica posterior é tratada como nova ocorrência da fonte; para status 3,
    // a 1ª ocorrência representa Pronto e a repetição confirma a etapa final.
    const sourceOccurrence = sameFingerprintEvents.filter((row: any) => row.processing_status !== "error").length + 1;

    eventLog = await entities.WebhookEvent.create({
      organization_id: organizationId,
      store_id: inboundStoreId,
      order_id: orderId,
      status,
      idempotency_key: idempotencyKey,
      headers: safeHeaders(req.headers),
      raw_payload: payload,
      processing_status: "received",
      received_at: receivedAt,
      processed_at: "",
      error_message: "",
    });

    const result = await normalizeOrder(base44, payload, eventLog, receivedAt, organizationId, expectedStoreId, sourceOccurrence);
    return Response.json({
      received: true,
      processed: true,
      order_id: result.orderId,
      status: result.status,
      operational_state: result.operational_state,
      operational_label: result.operational_label,
      source_occurrence: sourceOccurrence,
    });
  } catch (error) {
    const status = error instanceof WebhookError ? error.status : 500;
    const code = error instanceof WebhookError ? error.code : "INTERNAL_ERROR";
    const message = error instanceof Error ? error.message : "Erro interno.";
    if (eventLog?.id) {
      await entities.WebhookEvent.update(String(eventLog.id), {
        processing_status: "error",
        processed_at: new Date().toISOString(),
        error_message: `${code}: ${message}`.slice(0, 2000),
      }).catch(() => undefined);
    }
    console.error("instadelivery_webhook_error", { code, message });
    return Response.json({ received: false, error: code, message }, { status });
  }
}

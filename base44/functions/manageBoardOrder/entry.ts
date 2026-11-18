import { createClientFromRequest } from "npm:@base44/sdk@0.8.59";
import {requireTenantPermissions} from "./requireTenantPermissions.mjs";

// Confirm payment or cancel an owned, native order. Imported InstaDelivery orders stay read-only.
export default async function(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "Método não permitido." }, { status: 405 });
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: "Faça login para continuar." }, { status: 401 });

    const rawBody = await req.text();
    if (rawBody.length > 8000) return Response.json({ error: "Solicitação muito grande." }, { status: 413 });
    const body = JSON.parse(rawBody || "{}");
    const action = String(body.action || "");
    const id = String(body.id || "");
    const organization = String(body.organization_id || "");
    const expectedStatus = String(body.expected_status || "");
    if (!["mark_paid","cancel"].includes(action) || !id || id.length > 100 || !organization || organization.length > 120 || !expectedStatus) {
      return Response.json({ error: "Ação inválida." }, { status: 400 });
    }
    const permission=action==="mark_paid"?"can_change_payment":"can_cancel_orders";
    if(!(await requireTenantPermissions(base44,user,organization,[permission])))return Response.json({error:"Seu perfil não permite esta operação."},{status:403});
    const result = await base44.asServiceRole.entities.NativeOrder.filter({ id, organization_id: organization }, { limit: 1 });
    const order = (result.items || result || [])[0];
    if (!order) return Response.json({ error: "Pedido não encontrado nesta empresa." }, { status: 404 });
    if (order.status !== expectedStatus) return Response.json({ error: "Pedido atualizado por outra pessoa. Recarregue a tela." }, { status: 409 });

    const now = new Date().toISOString();
    let change;
    if (action === "mark_paid") {
      if (order.status === "cancelled") return Response.json({ error: "Pedido cancelado não pode receber pagamento." }, { status: 409 });
      if (order.payment_status === "paid") return Response.json({ ok: true, already_applied: true });
      change = { payment_status: "paid", paid_at: now };
    } else {
      const reason = String(body.reason || "").trim().slice(0, 500);
      if (reason.length < 3) return Response.json({ error: "Informe o motivo do cancelamento." }, { status: 400 });
      if (!["received", "preparing"].includes(order.status)) return Response.json({ error: "Só é permitido cancelar antes do pedido ficar pronto." }, { status: 409 });
      if (order.payment_status === "paid") return Response.json({ error: "Pedido já pago. Faça a conferência/estorno antes de cancelar." }, { status: 409 });
      change = { status: "cancelled", cancellation_reason: reason, cancelled_at: now };
    }
    const updated = await base44.asServiceRole.entities.NativeOrder.updateMany(
      { id, organization_id: organization, status: expectedStatus, updated_date: order.updated_date },
      { $set: change }
    );
    if (updated.updated !== 1) return Response.json({ error: "Outra pessoa modificou o pedido. Atualize e tente novamente." }, { status: 409 });
    let notification_status;
    if(action==="cancel"){
      try {
        const response=await base44.functions.invoke("nexWhatsAppCommerce",{
          action:"order_status_notification",organization_id:organization,order_id:id,expected_status:"cancelled"
        });
        const sent=response?.data||response;
        notification_status=sent?.sent===true?"sent":sent?.skipped===true?"skipped":"failed";
      }catch(error){
        notification_status="failed";
        console.warn("native_cancel_notification_failed",String(error?.name||"SEND_ERROR").slice(0,40));
      }
    }
    return Response.json({ ok: true, action, ...(notification_status?{notification_status}:{}) });
  } catch (e) {
    console.error("manageBoardOrder_failed", e);
    return Response.json({ error: "Não foi possível atualizar o pedido." }, { status: 500 });
  }
}
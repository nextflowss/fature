import { OrderValidationError, toCents } from "./pricing.mjs";
export function couponCode(value) {
  const code=String(value??"").trim().toUpperCase().slice(0,30);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new OrderValidationError("Código de cupom inválido.");
  return code;
}
export function computeCoupon(coupon,subtotal,at=new Date()) {
  if (!coupon || coupon.active===false) throw new OrderValidationError("Cupom inexistente ou inativo.");
  if (coupon.starts_at && new Date(coupon.starts_at)>at) throw new OrderValidationError("Cupom ainda não está ativo.");
  if (coupon.ends_at && new Date(coupon.ends_at)<at) throw new OrderValidationError("Cupom expirado.");
  const min=toCents(coupon.min_order||0,"Valor mínimo");
  const subtotalCents=toCents(subtotal,"Subtotal");
  if (subtotalCents<min) throw new OrderValidationError("Pedido abaixo do valor mínimo para este cupom.");
  const value=Number(coupon.value);
  if (!Number.isFinite(value)||value<=0) throw new OrderValidationError("Cupom com configuração inválida.");
  let discount;
  if (coupon.discount_type==="fixed")discount=toCents(value,"Desconto fixo");
  else if (coupon.discount_type==="percent"&&value<=100)discount=Math.round(subtotalCents*value/100);
  else throw new OrderValidationError("Tipo ou percentual de cupom inválido.");
  if (coupon.max_discount!=null&&coupon.max_discount!=="")discount=Math.min(discount,toCents(coupon.max_discount,"Limite de cupom"));
  return Math.min(discount,subtotalCents)/100;
}

export class StockError extends Error { constructor(message,status=400){super(message);this.status=status;} }
export const roundStock=value=>Math.round((Number(value)+Number.EPSILON)*1000)/1000;
export function adjustBalance(before,direction,quantity) {
  const start=Number(before), qty=Number(quantity);
  if(!Number.isFinite(start)||start<0||!Number.isFinite(qty)||qty<0||qty>1e7) throw new StockError("Quantidade inválida.");
  if(!["entry","exit","set"].includes(direction)) throw new StockError("Tipo de movimentação inválido.");
  if(direction!=="set"&&qty===0) throw new StockError("Informe uma quantidade maior que zero.");
  if(roundStock(qty)!==qty) throw new StockError("Use até três casas decimais.");
  const after=roundStock(direction==="entry"?start+qty:direction==="exit"?start-qty:qty);
  if(after<0) throw new StockError("Estoque insuficiente para registrar esta saída.",409);
  if(after>1e8) throw new StockError("Saldo máximo excedido.");
  return {before:roundStock(start),after,delta:roundStock(after-start)};
}
export const checkUnit = unit => ["un","g","kg","ml","l"].includes(unit);

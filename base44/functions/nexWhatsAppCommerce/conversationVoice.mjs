// This layer changes wording only; cart state, validated prices and checkout
// remain exclusively under the deterministic commerce model.
export const expressiveStyle=profile=>profile?.tone==="casual";
export function warmReply(reply,stage,profile){
 const text=String(reply||"");
 if(!expressiveStyle(profile))return text;
 if(stage==="complement"||stage==="complement_pair"){
  return text.replace(/^(\d+)x ([^\n!]+)!\n/,(_match,qty,item)=>"Certo, "+qty+"x *"+item+"*.\n");
 }
 if(stage==="cart"){
  return text.replace(/Mais algum item\? Diga o nome ou envie \*finalizar\*\./,
   "Deseja acrescentar algo ou podemos finalizar?");
 }
 if(stage==="channel")return "Como prefere receber o pedido: *delivery* ou *retirada na loja*?";
 if(stage==="zone"&&text.startsWith("Para qual bairro"))
  return "Qual é o bairro para entrega? Vou verificar a taxa cadastrada.";
 if(stage==="name"){
  if(/Pode me informar seu nome/.test(text))return "Qual nome devo colocar no pedido?";
  return text;
 }
 if(stage==="change")return text.replace(/^Vai precisar de troco\?/,"Vai precisar de troco?");
 if(stage==="review")return text;
 return text;
}

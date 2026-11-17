// Presentation-only personality. Never changes a stage, product, price or the
// checked-out cart. A merchant chooses this voice with the existing casual tone.
export const expressiveStyle=profile=>profile?.tone==="casual";
export function warmReply(reply,stage,profile){
 if(!expressiveStyle(profile))return String(reply||"");
 const text=String(reply||"");
 if(stage==="complement"||stage==="complement_pair"){
  return text.replace(/^(\d+)x ([^\n!]+)!\n/,(_,qty,item)=>
   "Aiii, *"+item+"*! 😍 Escolha maravilhosa, meu bem!\n");
 }
 if(stage==="cart"){
  return text.replace(/^Adicionado:\s*/,"Anotadinho com carinho! 💖\n")
   .replace(/Mais algum item\? Diga o nome ou envie \*finalizar\*\./,
    "Quer acrescentar mais alguma delícia ou já fechamos? ✨")
   .replace(/Quer \*adicionar\* algum produto ou \*finalizar\* seu pedido\?/,
    "Me conta, meu bem: mais alguma coisinha ou seguimos? 💕");
 }
 if(stage==="channel")return "Agora só me conta uma coisinha, meu bem: prefere *receber em casa* ou *retirar na loja*? 🛵💕";
 if(stage==="zone"){
  if(text.startsWith("Para qual bairro"))return "Ameeei! 💕 Qual é o seu bairro? Já confiro a taxa de entrega certinha pra você.";
  return text;
 }
 if(stage==="address"){
  if(/Entrega em |taxa de entrega cadastrada:/i.test(text)){
   const headline=text.split("\n")[0];
   return headline+"\nMe manda seu *nome, rua e número*, meu bem? Se quiser adiantar, pode mandar tudo assim: *Ana; Rua Flores, 22; PIX*. 💕";
  }
  return text.replace(/Informe rua e número:/,"Me passa a rua e o número, meu bem:");
 }
 if(stage==="name"){
  if(/nome; pagamento/.test(text))return "Tá quase, meu bem! 💖 Me diz seu *nome* e como prefere pagar? Pode mandar juntinho: *Ana; PIX*.";
  if(/Pode me informar seu nome/.test(text))return "Como posso colocar seu nome na comanda, meu bem? 💕";
  return text;
 }
 if(stage==="payment"){
  if(text.startsWith("Obrigado,")){
   const name=String(text.match(/^Obrigado, ([^!]+)!/)?.[1]||"").slice(0,65);
   const methods=text.split("\n").slice(1).filter(x=>/PIX|Dinheiro|Cartão/.test(x))[0]||"";
   return "Obrigada, *"+name+"*! 💖 E pra pagar, o que fica melhor pra você?\n"+methods;
  }
  return text;
 }
 if(stage==="change")return text.replace(/^Vai precisar de troco\?/,"Amor, vai precisar de troco? 💵").replace(/^Qual o valor em dinheiro para o troco\?/,"Troco pra quanto, meu bem?");
 if(stage==="review")return "Amor, confere se ficou tudo certinho! 💖\n\n"+text;
 if(stage==="product"&&text.startsWith("Não encontrei esse item")){
  return "Ahhh, meu bem, não achei essa opção no cardápio de agora. 💕\n"+text.split("\n").slice(1).join("\n");
 }
 return text;
}

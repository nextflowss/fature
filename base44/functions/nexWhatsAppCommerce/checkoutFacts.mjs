// One WhatsApp message can contain a street, house number, name and payment.
// Separate those fields before the conversation engine advances. Never infer a
// house number, nor accept a free-form phrase as a registered street.
const tidy=v=>String(v||"").replace(/\s+/g," ").trim();
const road=/^(?:rua|r\.?|avenida|av\.?|travessa|alameda|estrada|rodovia|quadra|loteamento|vila)\s+/i;
const personal=/\b(?:meu nome|me chamo|sou o|sou a|pode colocar|nome do pedido|vou pagar|pago no|pagamento|dinheiro|pix|cart[aã]o|d[eé]bito|cr[eé]dito)\b/i;
const house=/^\d{1,6}[A-Za-z]?$/;
const splitLines=v=>String(v||"").split(/\r?\n|;/).map(tidy).filter(Boolean);
export function extractVerifiedStreet(text){
 const input=tidy(text).slice(0,260);
 const pattern=/^((?:rua|r\.?|avenida|av\.?|travessa|alameda|estrada|rodovia|quadra|loteamento|vila)\s+[^,;\n]{1,115}),\s*(\d{1,6}[A-Za-z]?)(?=$|[\s,;.])/i;
 // Brazilian addresses often include a QUADRA before the house number.
 // "Rua C, QD 11, Casa 33" means house 33, never house 11.
 const quadra=/^((?:rua|r\.?|avenida|av\.?|travessa|alameda|estrada|rodovia|quadra|loteamento|vila)\s+[^,;\n]{1,115}?)[, ]+\s*(?:qd\.?|quadra)\s*(\d{1,5}[A-Za-z]?)[, ]+\s*(?:casa|numero|n[uú]mero|n[º°])\s*(\d{1,6}[A-Za-z]?)(?=$|[\s,;.])/i;
 const unit=input.match(quadra);
 const found=unit||input.match(pattern);
 if(!found)return null;
 const street=tidy(found[1]),number=unit?unit[3]:found[2];
 if(!road.test(street)||personal.test(street)||!house.test(number))return null;
 if(/\b(?:mande?i|ja enviei|isso|ai|ok|obrigad[oa]|confirm[ao])\b/i.test(street))return null;
 const rest=input.slice(found[0].length).trim().replace(/^[,;.]\s*/,"");
 return {street,number,...(unit?{reference:"Quadra "+unit[2]}:{}),rest};
}
export function extractCheckoutBundle(message){
 const text=String(message||"").trim().slice(0,550);
 const parts=splitLines(text);
 // Each line gets its own interpretation. Unparsed material is never put into
 // street/address_reference by default.
 let address=null;
 const leftover=[];
 for(const part of parts){
  const located=extractVerifiedStreet(part);
  if(located&&!address){
   address={street:located.street,number:located.number,...(located.reference?{reference:located.reference}:{})};
   if(located.rest)leftover.push(located.rest);
  }else leftover.push(part);
 }
 return {address,other:tidy(leftover.join(" ")).slice(0,240)};
}
export function streetLooksLikeSpeech(input){
 const text=tidy(input);
 // An answer such as "já mandei" or a person's name is not a street.
 return !road.test(text)||personal.test(text)&&!extractVerifiedStreet(text);
}

// Customer-facing WhatsApp order layouts. Only the title and closing sentence use emojis.
// Formatting does not mutate an order, payment, status or the original persisted values.
const clean=(value,max=250)=>String(value??"").trim().slice(0,max);
const validAmount=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))&&Number(value)>=0;
export const orderMoney=value=>validAmount(value)?
 new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(Number(value)):null;
const nonempty=lines=>lines.filter(line=>line!==undefined&&line!==null&&line!=="");
const message=blocks=>blocks.filter(block=>block&&block.trim()).join("\n\n");

export function orderIdentifier(order){
 const ticket=Number(order?.ticket_number);
 const hasTicket=Number.isSafeInteger(ticket)&&ticket>0;
 const code=clean(order?.order_number||order?.id||order?.order_id,200).slice(-6).toUpperCase();
 return [hasTicket?"*Senha "+ticket+"*":null,code?"Comanda #"+code:null].filter(Boolean).join(" | ");
}

export function orderItemLines(items){
 if(!Array.isArray(items))return [];
 return items.filter(item=>item&&clean(item.name)).map(item=>{
  const number=Number(item.quantity);
  const qty=Number.isSafeInteger(number)&&number>0?number:1;
  const complements=(Array.isArray(item.selected_complements)?item.selected_complements:[])
   .flatMap(group=>Array.isArray(group?.options)?group.options:[])
   .map(option=>clean(option?.name,120)).filter(Boolean);
  const selection=complements.length?" ("+complements.join(", ")+")":"";
  const amount=orderMoney(item.total);
  const note=clean(item.notes,180);
  return qty+"x "+clean(item.name,200)+selection+
   (amount?" · "+amount:"")+(note?" · Obs: "+note:"");
 });
}

export function orderUnitCount(items){
 return (Array.isArray(items)?items:[]).reduce((sum,item)=>{
  const qty=Number(item?.quantity);
  return sum+(Number.isSafeInteger(qty)&&qty>0?qty:0);
 },0);
}

export function orderDeliveryAddress(order,label="Entrega"){
 const street=clean(order?.address_street),number=clean(order?.address_number,50);
 const district=clean(order?.address_district,150),reference=clean(order?.address_reference,150);
 if(!street)return "";
 return label+": "+street+(number?", "+number:"")+(district?" · "+district:"")+
  (reference?" ("+reference+")":"");
}

export function orderPayment(order,{compact=false}={}){
 const method=clean(order?.payment_method,60);
 if(!method)return "";
 const paid=order?.payment_status==="paid";
 const isCash=/^dinheiro\b/i.test(method);
 let state=paid?"confirmado":isCash?
  "a pagar na "+(order?.fulfillment_type==="pickup"?"retirada":"entrega"):"pendente";
 const value=method+" "+state;
 return compact?value:"Pagamento: "+value;
}

function orderTotals(order,{breakdown=false}={}){
 const total=orderMoney(order?.total),subtotal=orderMoney(order?.subtotal);
 const isDelivery=order?.fulfillment_type==="delivery";
 const fee=isDelivery?orderMoney(order?.delivery_fee):null;
 const totals=breakdown?[nonempty([subtotal?"Itens: "+subtotal:"",fee?"Entrega: "+fee:""]).join(" | ")]:[];
 if(total)totals.push("*Total: "+total+"*");
 return totals.filter(Boolean);
}

function orderLocation(order,store){
 if(order?.fulfillment_type==="delivery")return orderDeliveryAddress(order);
 if(order?.fulfillment_type==="pickup"){
  const street=clean(store?.address_street),number=clean(store?.address_number,50);
  return "Retirada: na loja"+(street?" · "+street+(number?", "+number:""):"");
 }
 if(order?.fulfillment_type==="table")return "Mesa: "+clean(order?.table_label,60);
 return "";
}

function orderForecast(store,estimate,order){
 if(order?.fulfillment_type!=="delivery")return "";
 const time=clean(estimate||store?.estimated_delivery_time,60);
 return time?"Previsão: "+time:"";
}

export function formatCustomerOrderMessage(order,{event,store={},estimate}={}){
 if(!order)return "";
 const type=order.fulfillment_type;
 const code=orderIdentifier(order);
 const name=clean(order.customer_name,120);
 const payment=orderPayment(order);
 const compactPayment=orderPayment(order,{compact:true});
 const total=orderMoney(order.total);
 const address=orderLocation(order,store);
 const forecast=orderForecast(store,estimate,order);
 const count=orderUnitCount(order.items);
 const units=count?count+" "+(count===1?"item":"itens"):"";
 const totals=orderTotals(order);
 const titleBody=(title,body,closing)=>message([
  title,code,nonempty(body).join("\n"),closing
 ]);
 switch(event){
  case "registered":
   return titleBody("✅ *PEDIDO REGISTRADO*",[
    name?"Cliente: "+name:"",
    address,
    nonempty([total?"*Total: "+total+"*":"",compactPayment]).join(" | "),
    forecast
   ],"Seu pedido está aguardando o aceite da loja. Aviso assim que tiver novidades! 😊");
  case "accepted":
  case "preparing":{
   const details=orderItemLines(order.items);
   const values=orderTotals(order,{breakdown:true});
   const itemBlock=details.length?"*Resumo do pedido*\n"+details.join("\n"):"";
   return message([
    "👨‍🍳 *PEDIDO ACEITO!*",code,itemBlock,
    nonempty([...values,address,payment,forecast]).join("\n"),
    (name?"Tudo certo, "+name+"! ":"")+"Seu pedido já está em preparação. 😋"
   ]);
  }
  case "ready":
   if(type==="pickup"){
    return titleBody("🛍️ *PRONTO PARA RETIRADA!*",[
     name?"Cliente: "+name:"",
     nonempty([units,totals[0]||""]).join(" | "),
     payment
    ],"Seu pedido está prontinho! É só informar a "+
     (Number.isSafeInteger(Number(order.ticket_number))&&Number(order.ticket_number)>0?
      "senha "+Number(order.ticket_number):"comanda")+" no balcão. 😋");
   }
   return titleBody("🍽️ *PEDIDO PRONTO!*",[
    nonempty([units,totals[0]||""]).join(" | "),payment
   ],type==="delivery"?"Seu pedido está pronto e aguardando a saída para entrega. 😊":
    "Seu pedido está pronto! Nossa equipe já pode atender você. 😊");
  case "out_for_delivery":
   if(type!=="delivery")return "";
   return titleBody("🛵 *SAIU PARA ENTREGA!*",[
    orderDeliveryAddress(order,"Destino"),
    nonempty([totals[0]||"",compactPayment]).join(" | ")
   ],"Seu pedido está a caminho! Daqui a pouquinho chega por aí. 😊");
  case "completed":
   return titleBody("✅ *PEDIDO CONCLUÍDO!*",[
    nonempty([totals[0]||"",payment]).join(" | ")
   ],"Pedido concluído. Obrigado pela preferência! 😊");
  case "cancelled":
   return titleBody("❌ *PEDIDO CANCELADO*",[
    nonempty([totals[0]||"",payment]).join(" | ")
   ],"Seu pedido foi cancelado no sistema. Se precisar de ajuda, fale com a loja. 🙂");
  default:return "";
 }
}

import { createRefreshBatch } from "@/components/delivery/performance/refreshBatch.mjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { ArrowRight, Plus, RefreshCw, ShoppingCart, UtensilsCrossed, X } from "lucide-react";
import ProductCustomizer from "@/components/delivery/ProductCustomizer";
import PosKitchenDispatch from "@/components/delivery/kitchen/PosKitchenDispatch";
import PosCustomerForm from "@/components/delivery/pos/PosCustomerForm";
import PosCatalog from "@/components/delivery/pos/PosCatalog";
import PosCart from "@/components/delivery/pos/PosCart";
import PosCouponsPanel from "@/components/delivery/pos/PosCouponsPanel";
import PosPendingSales from "@/components/delivery/pos/PosPendingSales";
import NativeTableOrders from "@/components/delivery/pos/NativeTableOrders";
import {useTenantPermissions} from "@/components/delivery/users/useTenantPermissions.js";
import { isGroupVisible, isProductAvailable, isComplementActive, isOptionActive } from "@/components/delivery/catalog/catalogModel.mjs";
import { addItem, createDraft, itemSignature, isSentLineEditable, money, pricePreview, validateCustomer, validatePayment, cleanPhone, cents, scopeCustomerForMode, hasUnsavedPosDraft, draftForNewTable } from "@/components/delivery/pos/posModel.mjs";

const asArray = response=>Array.isArray(response)?response:(response?.items||[]);
const errorMessage = error=>error?.response?.data?.error||error?.message||"Não foi possível completar a operação.";

const fromSaved = sale => {
  const previous=createDraft(0);
  const customer={...previous.customer,name:sale.customer_name||"",phone:sale.customer_phone||"",
    table_label:sale.table_label||"",district:sale.address_district||"",street:sale.address_street||"",
    number:sale.address_number||"",reference:sale.address_reference||"",
    email:sale.customer_email||"",cpf:sale.customer_cpf||"",birthday:sale.customer_birthday||""};
  const items=(sale.items||[]).map(item=>({...item,
    selections:(item.selected_complements||[]).map(g=>({group_id:g.group_id,option_ids:(g.options||[]).map(o=>o.id)})),
    line_key:item.line_key||itemSignature(item),
  }));
  return {mode:"table",customer,items,discount:String(Math.max(0,Number(sale.discount||0)-Number(sale.coupon_discount||0))),extra_fee:String(sale.extra_fee||""),coupon_code:sale.coupon_code||"",coupon_discount:Number(sale.coupon_discount||0),
    notes:sale.notes||"",savedTable:sale,tableDirty:false,payment_method:sale.payment_method||"Dinheiro",cash_received:"",payment_parts:[],
  };
};

const itemForCart = entry => {
  const product_id=entry.product_id||entry.id;
  const line={product_id,name:entry.name,unit_price:Number(entry.price||0),quantity:Number(entry.quantity||1),
    selections:entry.selections||[],selected_complements:entry.selected_complements||[],notes:entry.notes||""};
  return {...line,line_key:itemSignature(line)};
};

export default function PosPanel({selectedOrganization,currentUser,exitGuardRef}) {
  const cache=useQueryClient();
  const [drafts,setDrafts]=useState(()=>[createDraft(1),createDraft(2)]);
  const [activeId,setActiveId]=useState(1);
  const [nextId,setNextId]=useState(3);
  const [search,setSearch]=useState("");
  const [category,setCategory]=useState("all");
  const [customizing,setCustomizing]=useState(null);
  const [pendingSale,setPendingSale]=useState(null);
  const [busy,setBusy]=useState(false);
  const [customerBusy,setCustomerBusy]=useState(false);
  const [couponOpen,setCouponOpen]=useState(false);
  const [couponBusy,setCouponBusy]=useState(false);
  const [tableQuickSearch,setTableQuickSearch]=useState("");
  const lock=useRef(false);
  const draft=drafts.find(d=>d.id===activeId)||drafts[0];
  const operationInProgress=()=>lock.current||busy||customerBusy||couponBusy;
  useEffect(()=>{
    const dirty=drafts.some(hasUnsavedPosDraft);
    const working=busy||customerBusy||couponBusy;
    const canLeave=()=>{
      if(lock.current||working){toast.info("Aguarde a operação do PDV terminar.");return false;}
      return !dirty||window.confirm("Existem alterações não salvas no PDV. Sair e descartar essas alterações?");
    };
    if(exitGuardRef)exitGuardRef.current=canLeave;
    const beforeUnload=event=>{
      if(!dirty&&!working&&!lock.current)return;
      event.preventDefault();
      event.returnValue="";
    };
    if(dirty||working)window.addEventListener("beforeunload",beforeUnload);
    return ()=>{
      if(exitGuardRef?.current===canLeave)exitGuardRef.current=null;
      window.removeEventListener("beforeunload",beforeUnload);
    };
  },[drafts,busy,customerBusy,couponBusy,exitGuardRef]);
  const {permissions}=useTenantPermissions(selectedOrganization,currentUser);
  const canOperate=permissions.can_operate_pos===true;
  const update=(transform)=>setDrafts(prev=>prev.map(d=>d.id===activeId?transform(d):d));
  const patch=(values)=>update(d=>({
    ...d,...values,
    // Changing the payment method never changes the unpaid items in an existing table.
    tableDirty:d.savedTable && ["discount","extra_fee","notes","coupon_code","coupon_discount"].some(field=>Object.hasOwn(values,field)) ? true : d.tableDirty,
  }));
  const setCustomer=(field,value)=>update(d=>({...d,customer:{...d.customer,[field]:value},tableDirty:d.savedTable?true:d.tableDirty}));
  const products=useQuery({
    queryKey:["pos-products",selectedOrganization],enabled:!!selectedOrganization,
    queryFn:async()=>asArray(await base44.entities.Product.filter({organization_id:selectedOrganization,active:true},{sort:"sort_order",limit:500})),
    staleTime:20000,
  });
  const groups=useQuery({
    queryKey:["pos-complement-groups",selectedOrganization],enabled:!!selectedOrganization,
    queryFn:async()=>asArray(await base44.entities.ComplementGroup.filter({organization_id:selectedOrganization,active:true},{limit:200})),
    staleTime:20000,
  });
  const categories=useQuery({
    queryKey:["pos-product-categories",selectedOrganization],enabled:!!selectedOrganization,
    queryFn:async()=>asArray(await base44.entities.ProductCategory.filter({organization_id:selectedOrganization,active:true},{sort:"sort_order",limit:200})),
    staleTime:30000,
  });
  const tables=useQuery({
    queryKey:["pos-tables",selectedOrganization],enabled:!!selectedOrganization,
    queryFn:async()=>asArray(await base44.entities.PosSale.filter({organization_id:selectedOrganization,sale_type:"table",table_status:"open"},{sort:"-opened_at",limit:150})),
    staleTime:7000,refetchInterval:15000,
  });
  const profile=useQuery({
    queryKey:["store-profile",selectedOrganization],enabled:!!selectedOrganization,
    queryFn:async()=>asArray(await base44.entities.StoreProfile.filter({organization_id:selectedOrganization},{limit:2}))[0]||null,
    staleTime:60000,
  });
  useEffect(()=>{
    if(!selectedOrganization)return;
    const batch=createRefreshBatch(()=>cache.invalidateQueries({queryKey:["pos-tables",selectedOrganization]}),250);
    const unsub=base44.entities.PosSale.subscribe(event=>{
      if(event?.data?.organization_id && event.data.organization_id!==selectedOrganization) return;
      batch.request();
    });
    return ()=>{batch.dispose();unsub?.();};
  },[selectedOrganization,cache]);
  const allCategories=categories.data||[];
  const categoryList=allCategories.filter(isGroupVisible);
  const catById=new Map(allCategories.map(row=>[row.id,row]));
  const productList=(products.data||[]).filter(item=>isProductAvailable(item,catById.get(item.category_id)) && (!item.category_id||catById.has(item.category_id)));
  const options=(groups.data||[]).filter(isComplementActive);
  const fee=draft.mode==="delivery"?Number(profile.data?.delivery_fee_default||0):0;
  const totals=useMemo(()=>pricePreview(draft.items,{discount:(cents(draft.discount||0)+cents(draft.coupon_discount||0))/100,extraFee:draft.extra_fee||0,deliveryFee:fee}),[draft.items,draft.discount,draft.coupon_discount,draft.extra_fee,fee]);
  const outOfStock=draft.items.some(item=>{
    const itemData=productList.find(p=>p.id===item.product_id);
    return !itemData||itemData.available===false||itemData.stock_enabled&&Number(itemData.stock_quantity||0)<item.quantity;
  });
  const itemOptions = useMemo(()=>options.map(group=>({...group,options:(group.options||[]).filter(isOptionActive)})),[options]);

  const newTab=()=>{if(operationInProgress())return;const id=nextId;setNextId(n=>n+1);setDrafts(d=>[...d,createDraft(id)]);setActiveId(id);setPendingSale(null);setSearch("");setCategory("all");};
  const selectTab=id=>{if(operationInProgress())return;setActiveId(id);setPendingSale(null);};
  const closeTab=id=>{
    if(operationInProgress())return;
    if(drafts.length===1){toast.info("Mantenha ao menos um pedido aberto.");return;}
    const item=drafts.find(d=>d.id===id);
    if(hasUnsavedPosDraft(item)&&!window.confirm("Fechar esta aba? As alterações não salvas serão descartadas."))return;
    setDrafts(old=>old.filter(d=>d.id!==id));
    if(activeId===id){setActiveId(drafts.find(d=>d.id!==id)?.id||1);setPendingSale(null);setCustomizing(null);}
  };
  const modeChange=mode=>{
    if(draft.savedTable){toast.error("Feche ou deixe a comanda aberta antes de mudar a modalidade.");return;}
    update(d=>({...d,mode,customer:{...d.customer,table_label:mode==="table"?d.customer.table_label:""},tableDirty:false}));
  };
  const onAdd=entry=>{
    const item=itemForCart(entry);
    update(d=>({
      ...d,items:customizing?.index!=null?d.items.map((old,i)=>i===customizing.index?item:old):addItem(d.items,item),
      coupon_code:"",coupon_discount:0,tableDirty:d.savedTable?true:d.tableDirty,
    }));
    setCustomizing(null);
  };
  const onPick=product=>{
    if(!canOperate||lock.current)return;
    if(options.some(group=>(group.product_ids||[]).includes(product.id)))setCustomizing({product,index:null});
    else onAdd({id:product.id,product_id:product.id,name:product.name,price:Number(product.price||0),quantity:1,selections:[],notes:""});
  };
  const adjustQty=(index,delta)=>{
    const item=draft.items[index];
    if(!item)return;
    if(delta<0&&draft.savedTable&&!isSentLineEditable(item,draft.savedTable.kitchen_batches||[])){toast.error("Este item já foi enviado. Não é possível reduzir sua quantidade.");return;}
    update(d=>({...d,items:d.items.map((row,i)=>i===index?{...row,quantity:Math.max(0,Math.min(30,row.quantity+delta))}:row).filter(row=>row.quantity>0),coupon_code:"",coupon_discount:0,tableDirty:d.savedTable?true:d.tableDirty}));
  };
  const removeItem=index=>{
    const item=draft.items[index];
    if(draft.savedTable&&!isSentLineEditable(item,draft.savedTable.kitchen_batches||[])){toast.error("Este item já foi enviado à produção.");return;}
    update(d=>({...d,items:d.items.filter((_,i)=>i!==index),coupon_code:"",coupon_discount:0,tableDirty:d.savedTable?true:d.tableDirty}));
  };
  const editItem=index=>{
    const item=draft.items[index],product=productList.find(p=>p.id===item.product_id);
    if(!product){toast.error("Produto não encontrado no cardápio atual.");return;}
    if(draft.savedTable&&!isSentLineEditable(item,draft.savedTable.kitchen_batches||[])){toast.error("Item já enviado. Adicione outro item para ajustes.");return;}
    setCustomizing({product,index,initial:item});
  };
  const clear=()=>{
    if(draft.savedTable){toast.error("Uma comanda salva precisa manter seus itens. Edite apenas o que ainda não foi enviado.");return;}
    if(draft.items.length&&!window.confirm("Limpar os itens desta venda?"))return;
    update(d=>({...d,items:[],discount:"",extra_fee:"",notes:"",coupon_code:"",coupon_discount:0}));
  };
  const requestId=()=>{
    const id=draft.saleRequestId||crypto.randomUUID();
    if(!draft.saleRequestId)update(d=>({...d,saleRequestId:id}));
    return id;
  };
  const customerPayload=()=>scopeCustomerForMode(draft.mode,draft.customer);
  const payload=()=>({
    organization_id:selectedOrganization,client_request_id:requestId(),
    mode:draft.mode,customer:customerPayload(),notes:draft.notes,
    discount:cents(draft.discount||0)/100,extra_fee:cents(draft.extra_fee||0)/100,coupon_code:draft.coupon_code||"",
    items:draft.items.map(item=>({product_id:item.product_id,quantity:item.quantity,selections:item.selections||[],notes:item.notes||""})),
    payment_method:draft.payment_method,
    payment_parts:draft.payment_parts.map(part=>({...part,amount:cents(part.amount)/100})),
    cash_received:draft.cash_received===""?"":cents(draft.cash_received)/100,
  });
  const call=async data=>{
    const res=await base44.functions.invoke("managePosSale",data);
    if(!res.data?.ok)throw new Error(res.data?.error||"O servidor não confirmou a operação.");
    return res.data;
  };
  const validateCoupon=async(code)=>{
    setCouponBusy(true);
    try{
      if(!canOperate||!draft.items.length)throw new Error("Adicione produtos antes de validar o cupom.");
      const result=await call({action:"validate_coupon",organization_id:selectedOrganization,coupon_code:code,items:draft.items.map(item=>({product_id:item.product_id,quantity:item.quantity,selections:item.selections||[],notes:item.notes||""}))});
      patch({coupon_code:result.code,coupon_discount:result.discount});
      return result;
    }finally{setCouponBusy(false);}
  };
  const requireValid=(checkItems=true)=>{
    if(!canOperate)throw new Error("Somente administradores podem registrar vendas.");
    const issue=validateCustomer(draft.mode,draft.customer);
    if(issue)throw new Error(issue);
    if(checkItems&&!draft.items.length)throw new Error("Adicione produtos ao carrinho.");
    if(totals.error)throw new Error(totals.error);
    if(products.isLoading||groups.isLoading||products.isError||groups.isError)throw new Error("Aguarde a validação do cardápio.");
  };
  const refresh=async()=>{
    await Promise.all([products.refetch(),groups.refetch(),categories.refetch(),tables.refetch(),profile.refetch()]);
    toast.success("Dados atualizados.");
  };
  const openTable=async()=>{
    if(lock.current)return null;
    lock.current=true;setBusy(true);
    try{
      if(draft.mode!=="table")throw new Error("Selecione Mesa.");
      const label=draft.customer.table_label.trim();
      if(!label)throw new Error("Informe o número da mesa.");
      const data=await call({action:"open_table",organization_id:selectedOrganization,client_request_id:requestId(),customer:customerPayload()});
      update(d=>({...d,savedTable:data.sale,tableDirty:d.items.length>0}));
      await tables.refetch();
      toast.success(label+" aberta.");
      return data.sale;
    }catch(e){toast.error(errorMessage(e));return null;}
    finally{lock.current=false;setBusy(false);}
  };
  const chooseTable=table=>{
    if(operationInProgress())return false;
    if(draft.savedTable?.id===table.id)return true;
    const alreadyOpen=drafts.find(d=>d.savedTable?.id===table.id);
    if(alreadyOpen){selectTab(alreadyOpen.id);return true;}
    if(hasUnsavedPosDraft(draft)&&!window.confirm("Abrir outra comanda e descartar as alterações não salvas desta aba?"))return false;
    update(d=>({...createDraft(d.id),...fromSaved(table)}));
    setPendingSale(null);
    return true;
  };
  const handleTableQuick=()=>{
    if(operationInProgress())return;
    const q=tableQuickSearch.trim();
    if(!q)return;
    const label=/^mesa\s/i.test(q)?q:"Mesa "+q.padStart(2,"0");
    const selected=(tables.data||[]).find(table=>String(table.table_label||"").toLocaleLowerCase("pt-BR")===label.toLocaleLowerCase("pt-BR"));
    if(selected){if(chooseTable(selected))setTableQuickSearch("");return;}
    if(draft.savedTable&&hasUnsavedPosDraft(draft)&&!window.confirm("Abrir uma nova mesa e descartar as alterações não salvas desta comanda?"))return;
    if(!draft.savedTable&&draft.items.length&&!window.confirm("Trocar para uma nova mesa? O carrinho atual será mantido."))return;
    update(d=>draftForNewTable(d,label));
    setPendingSale(null);
    setTableQuickSearch("");
    toast.info("Mesa ainda não aberta. Use o botão Abrir mesa.");
  };
  // Save is idempotent within a given draft. Table saves use the server's updated_date CAS.
  const save=async({silently=false}={})=>{
    if(lock.current)return null;
    lock.current=true;setBusy(true);
    try{
      requireValid();
      const data=payload();
      if(draft.mode==="table"){
        let sale=draft.savedTable;
        if(!sale){
          const opened=await call({action:"open_table",organization_id:selectedOrganization,client_request_id:data.client_request_id,customer:data.customer});
          sale=opened.sale;
        }
        const updated=await call({...data,action:"save_table",sale_id:sale.id,expected_updated_date:sale.updated_date});
        update(d=>({...d,savedTable:updated.sale,tableDirty:false,items:updated.sale?.items?.map((row,i)=>({...row,selections:d.items[i]?.selections||[],line_key:row.line_key||d.items[i]?.line_key}))||d.items}));
        await tables.refetch();
        if(!silently)toast.success("Itens salvos na comanda.");
        return updated.sale;
      }
      const result=await call({...data,action:"save_order"});
      setPendingSale(result.sale);
      cache.invalidateQueries({queryKey:["pos-pending-sales",selectedOrganization]});
      update(d=>({...d,items:[],saleRequestId:null,notes:"",discount:"",extra_fee:""}));
      if(!silently)toast.success("Pedido salvo! Envie os itens para preparo.");
      return result.sale;
    }catch(e){toast.error(errorMessage(e));return null;}
    finally{lock.current=false;setBusy(false);}
  };
  const send=async()=>{
    if(operationInProgress())return;
    let sale=draft.savedTable;
    if(!sale||draft.tableDirty||draft.mode!=="table"){
      sale=await save({silently:true});
      if(!sale)return;
    }
    if(!sale.kitchen_dispatch_pending){toast.info("Não há novos itens aguardando envio.");return;}
    if(lock.current)return;
    lock.current=true;
    try{
      setBusy(true);
      const res=await base44.functions.invoke("manageKitchen",{action:"dispatch",source:"pos",id:sale.id,organization_id:selectedOrganization,expected_status:"pending"});
      if(!res.data?.ok)throw new Error(res.data?.error||"Falha ao enviar preparo.");
      const latest=await base44.entities.PosSale.get(sale.id);
      if(draft.mode==="table")update(d=>({...d,savedTable:latest,tableDirty:false}));
      else setPendingSale(null);
      toast.success("Itens enviados para Pedidos.");
      await tables.refetch();
      cache.invalidateQueries({queryKey:["order-board",selectedOrganization]});
    }catch(e){toast.error(errorMessage(e));}
    finally{lock.current=false;setBusy(false);}
  };
  const finalize=async(confirmed)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);
    try{
      requireValid();
      const payErr=validatePayment(draft.payment_method,totals.total,{cashReceived:draft.cash_received,paymentParts:draft.payment_parts});
      if(payErr)throw new Error(payErr);
      if(!confirmed)throw new Error("Confirme o recebimento do pagamento.");
      if(!window.confirm("Confirmar "+money.format(totals.total)+" recebido e finalizar a venda?"))return;
      const data=payload();
      let response;
      if(draft.mode==="table"){
        if(!draft.savedTable)throw new Error("Abra e salve a mesa antes de fechar a conta.");
        if(draft.tableDirty)throw new Error("Salve as alterações da comanda antes de fechar.");
        response=await call({...data,action:"close_table",sale_id:draft.savedTable.id,expected_updated_date:draft.savedTable.updated_date,payment_confirmed:true});
      }else {
        response=await call({...data,action:"finalize",payment_confirmed:true});
      }
      const completed=response.sale||{...draft.savedTable,table_status:"closed",payment_status:"paid"};
      setPendingSale(completed.kitchen_dispatch_pending?completed:null);
      update(d=>({...createDraft(d.id),mode:d.mode}));
      toast.success("Venda finalizada e pagamento registrado.");
      await tables.refetch();
      cache.invalidateQueries({queryKey:["pos-pending-sales",selectedOrganization]});
      cache.invalidateQueries({queryKey:["pos-sales-report",selectedOrganization]});
      cache.invalidateQueries({queryKey:["order-board",selectedOrganization]});
    }catch(e){toast.error(errorMessage(e));}
    finally{lock.current=false;setBusy(false);}
  };
  const lookup=async()=>{
    const phone=cleanPhone(draft.customer.phone);
    if(phone.length<10){toast.error("Digite o telefone com DDD antes de buscar.");return;}
    setCustomerBusy(true);
    try{
      const res=await base44.entities.Customer.filter({organization_id:selectedOrganization,phone},{limit:10});
      const found=asArray(res)[0];
      if(!found){toast.info("Cliente não encontrado. Preencha os dados para continuar.");return;}
      update(d=>({...d,customer:{...d.customer,name:found.name||d.customer.name,phone:found.phone||d.customer.phone,
        customer_record_id:found.id,default_address:false,
        district:found.district||d.customer.district,street:found.street||d.customer.street,
        number:found.number||d.customer.number,reference:found.reference||d.customer.reference,
        city:found.city||d.customer.city,postal_code:found.postal_code||d.customer.postal_code,
        cpf:found.national_id||d.customer.cpf},tableDirty:d.savedTable?true:d.tableDirty}));
      toast.success("Cadastro do cliente localizado.");
    }catch(e){toast.error("Não foi possível pesquisar clientes: "+errorMessage(e));}
    finally{setCustomerBusy(false);}
  };
  const currentProduct=customizing?.product;
  return <div className="space-y-4 text-slate-100">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-bold text-white sm:text-2xl">PDV</h2><p className="mt-1 text-xs text-slate-400">Venda rápida · Balcão · Retirada · Delivery · Mesas</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-2 rounded-xl border border-white/10 bg-[#151922] p-1">
          <input aria-label="Número da mesa" placeholder="N. mesa + Enter" value={tableQuickSearch} onChange={e=>setTableQuickSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")handleTableQuick();}} className="w-28 bg-transparent px-2 text-xs text-slate-100 outline-none placeholder:text-slate-500 sm:w-36"/>
          <button onClick={handleTableQuick} aria-label="Buscar mesa" className="rounded-lg bg-amber-400/15 px-2.5 py-2 text-xs font-bold text-amber-200"><UtensilsCrossed className="h-4 w-4"/></button>
        </div>
        <button onClick={()=>setCouponOpen(true)} disabled={!canOperate} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-[#151922] px-3 text-xs font-semibold text-slate-300 hover:text-white">Cupons</button>
        <button onClick={refresh} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-[#151922] px-3 text-xs font-semibold text-slate-300 hover:text-white"><RefreshCw className="h-3.5 w-3.5"/>Atualizar</button>
      </div>
    </div>
    {pendingSale&&<PosKitchenDispatch key={pendingSale.id} sale={pendingSale} organization={selectedOrganization} canSend={permissions.can_operate_kitchen===true} onSent={()=>{setPendingSale(null);cache.invalidateQueries({queryKey:["order-board",selectedOrganization]});}}/>}
    <PosPendingSales organizationId={selectedOrganization} canOperate={permissions.can_change_payment===true} canCancel={permissions.can_cancel_orders===true}/>
    <NativeTableOrders organizationId={selectedOrganization} canOperate={permissions.can_change_payment===true}/>
    <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#151922] p-2">
      {drafts.map((item,index)=><div key={item.id} className={"flex shrink-0 items-center gap-1 rounded-xl border px-1 "+(activeId===item.id?"border-cyan-400/35 bg-cyan-400/15":"border-white/10 bg-[#0b0f16]")}>
        <button onClick={()=>selectTab(item.id)} className={"min-h-9 px-3 text-xs font-semibold "+(activeId===item.id?"text-cyan-200":"text-slate-400")}>Pedido {index+1}{item.items.length?" · "+item.items.reduce((n,i)=>n+i.quantity,0):""}</button>
        {drafts.length>1&&<button aria-label={"Fechar Pedido "+(index+1)} onClick={()=>closeTab(item.id)} className="rounded-lg p-1.5 text-slate-500 hover:text-rose-300"><X className="h-3.5 w-3.5"/></button>}
      </div>)}
      <button onClick={newTab} aria-label="Nova venda" className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-dashed border-cyan-400/35 text-cyan-300 hover:bg-cyan-400/10"><Plus className="h-4 w-4"/></button>
      <span className="ml-auto hidden shrink-0 text-[11px] text-slate-500 sm:block">Vendas simultâneas sem perder o carrinho</span>
    </div>
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(210px,0.93fr)_minmax(290px,1.6fr)_minmax(258px,1.06fr)] xl:gap-4">
      <div id="pos-customer" className="min-w-0"><PosCustomerForm draft={draft} onMode={modeChange} onCustomer={setCustomer} onLookup={lookup} customerBusy={customerBusy} openTables={tables.data||[]} onOpenTable={openTable} onSelectTable={chooseTable} canEdit={canOperate} tableBusy={busy}/></div>
      <div className="min-w-0"><PosCatalog products={productList} groups={options} categories={categoryList} loading={products.isLoading||categories.isLoading} blocked={products.isError||groups.isError||groups.isLoading||!canOperate} search={search} onSearch={setSearch} category={category} onCategory={setCategory} onPick={onPick}/></div>
      <PosCart draft={{...draft,sentEditable:Object.fromEntries(draft.items.map(item=>[item.line_key||itemSignature(item),isSentLineEditable(item,draft.savedTable?.kitchen_batches||[])]))}}
        onChange={patch} onQuantity={adjustQty} onRemove={removeItem} onEdit={editItem} totals={totals}
        onSave={()=>save()} onSend={send} onFinalize={finalize} onClear={clear} saving={busy} canOperate={canOperate} permissions={permissions} tableDirty={draft.tableDirty}
        stockAlert={outOfStock} onValidateCoupon={validateCoupon} couponBusy={couponBusy} onReview={()=>document.getElementById("pos-customer")?.scrollIntoView({behavior:"smooth",block:"start"})}/>
    </div>
    <div className="lg:hidden"><a href="#pos-cart" className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-4 z-40 flex items-center gap-2 rounded-full bg-cyan-400 px-5 py-3 text-xs font-bold text-[#071e28] shadow-2xl"><ShoppingCart className="h-4 w-4"/>{draft.items.reduce((s,i)=>s+i.quantity,0)} itens · {money.format(totals.total||0)} <ArrowRight className="h-4 w-4"/></a></div>
    {couponOpen&&<PosCouponsPanel organizationId={selectedOrganization} onClose={()=>setCouponOpen(false)}/>}
    {currentProduct&&<ProductCustomizer key={currentProduct.id+":"+String(customizing.index)} product={currentProduct} groups={itemOptions} initial={customizing.initial||null} primaryColor="#0891b2" theme="dark" onClose={()=>setCustomizing(null)} onAdd={onAdd}/>}
    <p className="text-xs text-slate-600">Os valores do PDV são conferidos no servidor antes de registrar vendas. Pagamentos são confirmados manualmente pelo operador.</p>
  </div>;
}

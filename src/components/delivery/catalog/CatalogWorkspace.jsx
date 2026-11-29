import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Layers3, Package, ListPlus, PauseCircle, Boxes, FlaskConical, RefreshCw, ChevronRight, AlertTriangle, CheckCircle2, ArrowRight } from "lucide-react";
import CatalogGroups from "./CatalogGroups";
import CatalogItems from "./CatalogItems";
import CatalogPauses from "./CatalogPauses";
import CatalogStock from "./CatalogStock";
import ComplementGroupsPanel from "@/components/delivery/ComplementGroupsPanel";
import { asArray, isGroupVisible, isProductAvailable, isTimedPause } from "./catalogModel.mjs";
import {useTenantPermissions} from "../users/useTenantPermissions.js";

const tabs=[
  {id:"groups",label:"Grupos",icon:Layers3,step:"01"},
  {id:"items",label:"Itens",icon:Package,step:"02"},
  {id:"complements",label:"Complementos",icon:ListPlus,step:"03"},
  {id:"pauses",label:"Pausas",icon:PauseCircle},
  {id:"stock",label:"Estoque",icon:Boxes},
  {id:"ingredients",label:"Matéria-prima",icon:FlaskConical},
];
class CatalogErrorBoundary extends React.Component {
  state={error:null};
  static getDerivedStateFromError(error){return {error};}
  componentDidCatch(error,info){console.error("Catalog screen error:",error,info);}
  render(){
    if(this.state.error)return <div role="alert" className="m-4 rounded-2xl border border-rose-400/25 bg-[#161922] p-6 text-center text-white">
      <AlertTriangle className="mx-auto h-8 w-8 text-rose-300"/>
      <h2 className="mt-2 text-lg font-bold">Não foi possível abrir esta seção</h2>
      <p className="mt-2 text-sm text-slate-400">Encontramos um erro inesperado nesta seção. Seus produtos e pedidos não foram excluídos.</p>
      <button className="mt-4 rounded-xl bg-cyan-300 px-5 py-2.5 text-sm font-bold text-slate-950" onClick={()=>this.setState({error:null})}>Tentar novamente</button>
    </div>;
    return this.props.children;
  }
}
function CatalogContent({selectedOrganization,currentUser,workspace="catalog",onOpenStock}) {
  const client=useQueryClient();
  const isStock=workspace==="stock";
  const [tab,setTab]=useState(isStock?"stock":"groups");
  const [selectedGroup,setSelectedGroup]=useState("all");
  const [focusProductId,setFocusProductId]=useState(null);
  const [pauseBusy,setPauseBusy]=useState(false);
  const org=selectedOrganization;
  const {permissions}=useTenantPermissions(org,currentUser);
  const canEdit=permissions.can_edit_store===true;
  const profile=useQuery({queryKey:["store-profile",org],enabled:!!org,
   queryFn:async()=>asArray(await base44.entities.StoreProfile.filter({organization_id:org},{limit:2}))[0]||null,staleTime:60000});
  const serviceMode=profile.data?.business_vertical==="services";
  const catalogTitle=isStock?"Estoque":"Catálogo";
  const groups=useQuery({
    queryKey:["product-categories",org],enabled:!!org,
    queryFn:async()=>asArray(await base44.entities.ProductCategory.filter({organization_id:org},{sort:"sort_order",limit:200})),
    staleTime:15000,
  });
  const products=useQuery({
    queryKey:["products",org],enabled:!!org,
    queryFn:async()=>asArray(await base44.entities.Product.filter({organization_id:org},{sort:"sort_order",limit:500})),
    staleTime:15000,
  });
  const complements=useQuery({
    queryKey:["complement-groups",org],enabled:!!org,
    queryFn:async()=>asArray(await base44.entities.ComplementGroup.filter({organization_id:org},{sort:"sort_order",limit:200})),
    staleTime:15000,
  });
  const ingredients=useQuery({
    queryKey:["catalog-ingredients",org],enabled:!!org,
    queryFn:async()=>asArray(await base44.entities.Ingredient.filter({organization_id:org},{sort:"name",limit:500})),
    staleTime:12000,
  });
  const lists=[groups,products,complements,ingredients];
  const loading=lists.some(q=>q.isLoading);
  const failed=lists.some(q=>q.isError);
  const refresh=async()=>{
    await Promise.all([
      ...lists.map(q=>q.refetch()),
      client.invalidateQueries({queryKey:["pos-products",org]}),
      client.invalidateQueries({queryKey:["pos-product-categories",org]}),
      client.invalidateQueries({queryKey:["pos-complement-groups",org]}),
      client.invalidateQueries({queryKey:["catalog-stock-movements",org]}),
    ]);
  };
  const categoryRows=groups.data||[],productRows=products.data||[],complementRows=complements.data||[],ingredientRows=ingredients.data||[];
  const categoryById=new Map(categoryRows.map(group=>[group.id,group]));
  const productCount=productRows.filter(p=>p.active!==false).length;
  const available=productRows.filter(p=>isProductAvailable(p,categoryById.get(p.category_id))).length;
  const paused=productRows.filter(p=>p.active!==false&&(p.available===false||isTimedPause(p)||!isGroupVisible(categoryById.get(p.category_id))&&p.category_id)).length;
  const low=ingredientRows.filter(row=>row.active!==false&&Number(row.stock_quantity||0)<=Number(row.min_stock||0)).length+
    productRows.filter(p=>p.stock_enabled&&Number(p.stock_quantity||0)<=Number(p.min_stock_alert||0)).length;
  const onPause=async(kind,row,action,optionId)=>{
    if(!canEdit||pauseBusy)return;
    setPauseBusy(true);
    try{
      const res=await base44.functions.invoke("manageCatalogPause",{
        organization_id:org,kind,id:row.id,option_id:optionId||"",
        action,expected_updated_date:row.updated_date,
      });
      if(!res.data?.ok)throw new Error(res.data?.error||"Servidor não confirmou a pausa.");
      await refresh();
      toast.success(action==="resume"?"Item reativado.":action==="1h"?"Pausado por 1 hora.":action==="3h"?"Pausado por 3 horas.":"Pausado até reativação.");
    }catch(err){toast.error(err?.response?.data?.error||err?.message||"Não foi possível alterar a pausa.");}
    finally{setPauseBusy(false);}
  };
  const onOpenItems=groupId=>{setSelectedGroup(groupId);setTab("items");};
  const onOpenComplements=productId=>{setFocusProductId(productId);setTab("complements");};
  return <div className="space-y-4 text-slate-100">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-xl font-extrabold text-white sm:text-2xl">{catalogTitle}</h2><p className="mt-1 text-xs text-slate-400">{isStock?"Gerencie produtos, insumos e movimentações.":serviceMode?"Cadastre serviços, preços e duração para pedidos de agendamento.":"Organize grupos, itens, complementos e pausas."}</p></div>
      <button onClick={refresh} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-[#151923] px-4 text-xs font-semibold text-slate-300 disabled:opacity-40"><RefreshCw className="h-4 w-4"/>Atualizar</button>
    </div>
    {!org&&<div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm text-amber-200">Selecione uma empresa para gerenciar o cardápio.</div>}
    {failed&&<div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-400/25 bg-rose-400/10 p-4 text-xs text-rose-200"><AlertTriangle className="h-4 w-4"/>Falha ao carregar parte do cardápio. Os dados anteriores não foram apagados.<button onClick={refresh} className="ml-auto rounded-lg border border-rose-300/25 px-3 py-2 font-bold">Tentar novamente</button></div>}
    {loading&&<div className="rounded-xl border border-white/10 bg-[#151923] p-7 text-center text-sm text-slate-400">Carregando os dados do cardápio...</div>}
    {!loading&&<div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
      {[
        {label:"Grupos ativos",count:categoryRows.filter(isGroupVisible).length,icon:Layers3,color:"text-cyan-300"},
        {label:"Itens disponíveis",count:available,icon:CheckCircle2,color:"text-emerald-300"},
        {label:"Itens pausados",count:paused,icon:PauseCircle,color:"text-amber-300"},
        {label:"Alertas de estoque",count:low,icon:AlertTriangle,color:"text-rose-300"}
      ].map(entry=><div key={entry.label} className="rounded-2xl border border-white/10 bg-[#151923] p-3 sm:p-4"><div className="flex items-center justify-between"><p className="text-[11px] font-medium text-slate-400">{entry.label}</p><entry.icon className={"h-4 w-4 "+entry.color}/></div><p className="mt-2 text-2xl font-extrabold text-white">{entry.count}</p></div>)}
    </div>}
    <nav aria-label="Gerenciamento de produtos" className="flex min-w-0 flex-wrap gap-2 rounded-2xl border border-white/10 bg-[#151923] p-2">
      {tabs.filter(item=>isStock?["stock","ingredients"].includes(item.id):!["stock","ingredients"].includes(item.id)).map(item=><button key={item.id} onClick={()=>setTab(item.id)} aria-current={tab===item.id?"page":undefined} className={"flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition sm:px-4 "+(tab===item.id?"bg-cyan-300 text-[#08242b] shadow-lg shadow-cyan-950/10":"bg-[#0d1119] text-slate-400 hover:bg-white/5 hover:text-white")}>
        <item.icon className="h-4 w-4"/>{item.label}
      </button>)}
    </nav>
    {!isStock&&<div className="flex flex-wrap items-center gap-1 text-[11px] font-medium text-slate-500">
      <button onClick={()=>setTab("groups")} className={tab==="groups"?"text-cyan-300":"hover:text-white"}>1. Grupos</button><ChevronRight className="h-3 w-3"/>
      <button onClick={()=>setTab("items")} className={tab==="items"?"text-cyan-300":"hover:text-white"}>2. Itens</button><ChevronRight className="h-3 w-3"/>
      <button onClick={()=>setTab("complements")} className={tab==="complements"?"text-cyan-300":"hover:text-white"}>3. Complementos</button>
      <span className="ml-auto text-slate-600">{productCount} item(ns) cadastrados</span>
    </div>}
    {canEdit===false&&<p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs text-amber-200">Acesso de consulta. Somente administradores podem cadastrar, pausar ou movimentar estoque.</p>}
    {!loading&&<div className="min-w-0">
      {tab==="groups"&&<CatalogGroups organizationId={org} groups={categoryRows} products={productRows} canEdit={canEdit} onPause={onPause} onOpenItems={onOpenItems} onRefresh={refresh}/>}
      {tab==="items"&&<CatalogItems isService={serviceMode} organizationId={org} groups={categoryRows} products={productRows} ingredients={ingredientRows} complements={complementRows} canEdit={canEdit} selectedGroup={selectedGroup} setSelectedGroup={setSelectedGroup} onChanged={refresh} onPause={onPause} onOpenComplements={onOpenComplements} onOpenStock={onOpenStock}/>}
      {tab==="complements"&&<div className="space-y-3"><p className="rounded-xl border border-white/10 bg-[#151923] p-3 text-xs text-slate-400">{focusProductId?"Vincule uma lista ao item selecionado no formulário de complementos.":"Crie listas reutilizáveis de adicionais, sabores e opcionais. Você pode pausar opções individualmente."}</p><ComplementGroupsPanel organizationId={org} products={productRows} canEdit={canEdit} focusProductId={focusProductId} onSaved={refresh}/></div>}
      {tab==="pauses"&&<CatalogPauses categories={categoryRows} products={productRows} groups={complementRows} canEdit={canEdit} onPause={onPause} onRefresh={refresh} busy={pauseBusy}/>}
      {tab==="stock"&&<CatalogStock organizationId={org} mode="products" products={productRows} ingredients={ingredientRows} canEdit={canEdit} onChanged={refresh}/>}
      {tab==="ingredients"&&<CatalogStock organizationId={org} mode="ingredients" products={productRows} ingredients={ingredientRows} canEdit={canEdit} onChanged={refresh}/>}
    </div>}
    <p className="flex items-start gap-2 text-[11px] leading-5 text-slate-600"><ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0"/>O Cardápio, o PDV e a loja online usam os mesmos grupos, preços e disponibilidade. Movimentações de matéria-prima são registradas à parte para não causar baixas financeiras ou de insumos sem confirmação.</p>
  </div>;
}
export default function CatalogWorkspace(props){return <CatalogErrorBoundary key={props.selectedOrganization}><CatalogContent {...props}/></CatalogErrorBoundary>;}

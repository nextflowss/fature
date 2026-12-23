import {ShoppingBag} from "lucide-react";
import {contrastText,readableBrandText} from "@/components/delivery/store/storefrontDesignModel.mjs";
import {startingPrice} from "@/components/delivery/catalog/catalogDisplayPrice.mjs";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});

/** Entire product card is the order action; no ambiguous + shortcut. */
export default function StorefrontProductCard({product,groups=[],primaryColor,onOrder,canOrder=true,layout="list",buttonLabel="Pedir",isService=false}){
  const displayPrice=isService?Number(product.price||0):startingPrice(product,groups);
 const enabled=Boolean(canOrder && product.available!==false && displayPrice!==null);
  const grid=layout==="grid";
  const btnColor=contrastText(primaryColor);
  const image=product.image_url
    ?<img src={product.image_url} alt={product.name} loading="lazy" className="h-full w-full object-cover"/>
    :<div className="flex h-full w-full items-center justify-center bg-slate-100"><ShoppingBag className="h-6 w-6 text-slate-300"/></div>;
  return <button type="button" disabled={!enabled} onClick={enabled?onOrder:undefined}
    aria-label={(enabled?buttonLabel+" ":"Indisponível: ")+product.name}
    className={"group flex w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:border-slate-300 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-65 "+
      (grid?"flex-col":"items-center gap-3 p-3")}>
    {grid&&<div className="h-28 w-full overflow-hidden bg-slate-100 sm:h-36">{image}</div>}
    <div className={"flex min-w-0 flex-1 flex-col "+(grid?"w-full gap-1 p-3":"gap-1")}>
      <h3 className="line-clamp-2 text-sm font-bold leading-5 text-slate-900">{product.name}</h3>
      {product.description&&<p className="line-clamp-2 text-xs leading-4 text-slate-500">{product.description}</p>}
      <div className={"flex flex-wrap items-center justify-between gap-2 "+(grid?"mt-auto pt-2":"mt-1")}>
        <strong className="text-sm font-extrabold" style={{color:readableBrandText(primaryColor,"#ffffff")}}>{displayPrice===null?"Indisponível":(Number(product.price)===0?"A partir de ":"")+money.format(displayPrice)}</strong>
        <span className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1 text-[11px] font-bold" style={enabled?{backgroundColor:primaryColor,color:btnColor}:{backgroundColor:"#e2e8f0",color:"#475569"}}>
          {enabled?buttonLabel:"Indisponível"}
        </span>
      </div>
    </div>
    {!grid&&<div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-24 sm:w-24">{image}</div>}
  </button>;
}

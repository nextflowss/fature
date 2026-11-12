import {ShoppingBag} from "lucide-react";
import {Image} from "@/components/ui/image";
import {orderedComplementGroups} from "@/components/delivery/catalog/complementSequence.mjs";
import {contrastText} from "@/components/delivery/store/storefrontDesignModel.mjs";
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});

export default function StorefrontGridCard({product,groups=[],primaryColor,onOrder,canOrder=true}){
  const enabled=canOrder&&product.available!==false;
  const complements=orderedComplementGroups(groups,product.id);
  return <article className="flex min-w-0 flex-col border-b border-border bg-card p-2 text-card-foreground sm:p-3">
    <button type="button" onClick={onOrder} disabled={!enabled} aria-label={(enabled?"Pedir ":"Indisponível: ")+product.name} className="block w-full text-left disabled:opacity-60">
      <div className="mx-auto mb-3 h-28 w-28 overflow-hidden rounded-md sm:h-36 sm:w-36">
        {product.image_url?<Image src={product.image_url} alt={product.name} fittingType="fit" className="h-full w-full object-contain"/>:<div className="flex h-full w-full items-center justify-center rounded-full border-2 border-current"><ShoppingBag className="h-12 w-12"/></div>}
      </div>
      <h3 className="text-xs font-bold leading-5 sm:text-sm">{product.name}</h3>
      {product.description&&<p className="mt-1 text-xs leading-4">{product.description}</p>}
      <p className="mt-1 text-xs font-bold">{money.format(Number(product.price||0))}</p>
    </button>
    <div className="mt-2 space-y-3 text-xs leading-4">
      {complements.map(group=><section key={group.id}>
        {group.description&&<p className="mb-1">{group.description}</p>}
        <h4 className="font-medium text-muted-foreground">{group.name}</h4>
        <ul className="mt-1 list-disc pl-4">{group.options.map(option=><li key={option.id}>{option.name} · {money.format(Number(option.price||0))}</li>)}</ul>
      </section>)}
    </div>
    <button type="button" onClick={onOrder} disabled={!enabled} className="mt-3 min-h-9 w-full rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50" style={{backgroundColor:primaryColor,color:contrastText(primaryColor)}}>{enabled?"Pedir":"Indisponível"}</button>
  </article>;
}
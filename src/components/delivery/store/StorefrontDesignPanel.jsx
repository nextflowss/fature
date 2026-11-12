import {useEffect,useMemo,useState} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {toast} from "sonner";
import {base44} from "@/api/base44Client";
import {Check,ExternalLink,Image as ImageIcon,LayoutGrid,List,Palette,RotateCcw,Save,Trash2,UploadCloud} from "lucide-react";
import {HEX_COLOR,STOREFRONT_DEFAULTS,contrastText,effectiveStorefrontDesign} from "./storefrontDesignModel.mjs";

const asArray=r=>Array.isArray(r)?r:(Array.isArray(r?.items)?r.items:[]);
const input="mt-1 w-full min-w-0 rounded-xl border border-white/15 bg-[#0a0f17] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/50 disabled:opacity-40";
const errorText=e=>e?.response?.data?.error||e?.message||"Não foi possível salvar o design.";
const colorSets=[
  {title:"Identidade e cabeçalho",items:[
    ["primary_color","Botões e destaques"],["accent_color","Cor secundária"],
    ["header_background_color","Cor de fundo da capa"],["header_text_color","Textos do cabeçalho"],
  ]},
  {title:"Grupos e produtos",items:[
    ["category_background_color","Fundo dos títulos dos grupos"],
    ["category_text_color","Texto dos títulos dos grupos"],
    ["page_background_color","Fundo do cardápio"],
  ]},
  {title:"Mensagem de boas-vindas",items:[
    ["welcome_background_color","Fundo da mensagem"],
    ["welcome_text_color","Texto da mensagem"],
  ]},
];

function ColorInput({title,value,onChange,disabled}){
  return <div className="min-w-0"><p className="text-xs font-medium text-slate-300">{title}</p>
    <div className="mt-1 flex items-center gap-2">
      <input aria-label={"Selecionar cor: "+title} type="color" disabled={disabled} value={HEX_COLOR.test(value)?value:"#ffffff"} onChange={e=>onChange(e.target.value)} className="h-10 w-11 shrink-0 cursor-pointer rounded-lg border border-white/20 bg-transparent p-0.5 disabled:cursor-not-allowed"/>
      <input aria-label={"Código hexadecimal: "+title} spellCheck={false} maxLength={7} value={value||""} onChange={e=>onChange(e.target.value)} disabled={disabled} className={input+" mt-0 font-mono"}/>
    </div>
  </div>;
}

function FileUpload({label,field,value,onChange,uploading,setUploading,disabled,helper,shape="cover"}){
  const upload=async e=>{
    const file=e.target.files?.[0];
    e.target.value="";
    if(!file)return;
    if(disabled||uploading)return;
    const allowed=["image/png","image/jpeg","image/webp"];
    const limit=field==="logo_url"?5:8;
    if(!allowed.includes(file.type)){toast.error("Use PNG, JPG ou WebP.");return;}
    if(file.size<1||file.size>limit*1024*1024){toast.error("Imagem muito grande. Limite de "+limit+" MB.");return;}
    setUploading(field);
    try{
      const result=await base44.integrations.Core.UploadFile({file});
      if(!result?.file_url||!/^https:\/\//.test(result.file_url))throw new Error("Upload não retornou um endereço de imagem válido.");
      onChange(result.file_url);
      toast.success(label+" enviado. Clique em Salvar aparência para aplicar.");
    }catch(err){toast.error(err?.message||"Não foi possível carregar a imagem.");}
    finally{setUploading("");}
  };
  return <div className="space-y-2 rounded-xl border border-white/10 bg-[#0d131c] p-3">
    <div className="flex items-start justify-between gap-2">
      <div><p className="text-xs font-bold text-white">{label}</p><p className="mt-1 text-[11px] leading-5 text-slate-400">{helper}</p></div>
      <ImageIcon className="h-4 w-4 shrink-0 text-slate-400"/>
    </div>
    <div className="flex items-center gap-3">
      <div className={"relative shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#282f3e_25%,transparent_25%,transparent_75%,#282f3e_75%,#282f3e),linear-gradient(45deg,#282f3e_25%,transparent_25%,transparent_75%,#282f3e_75%,#282f3e)] bg-[length:16px_16px] " +(shape==="logo"?"h-20 w-20":"h-20 w-32")}>
        {value?<img src={value} alt={"Prévia de "+label.toLowerCase()} className="h-full w-full object-contain"/>:<div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">Sem imagem</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        <label className={"inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-3 text-xs font-semibold text-cyan-100 "+(disabled||uploading?"pointer-events-none opacity-50":"")}>
          <UploadCloud className="h-4 w-4"/>{uploading===field?"Enviando...":"Carregar imagem"}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||Boolean(uploading)} onChange={upload} className="sr-only"/>
        </label>
        {value&&<button disabled={disabled||Boolean(uploading)} type="button" onClick={()=>onChange("")} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-white/10 px-3 text-xs text-slate-300 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Remover</button>}
      </div>
    </div>
  </div>;
}

function Preview({design,name}){
  const text=contrastText(design.primary_color);
  const grid=design.menu_layout==="grid";
  const logoSolid=design.logo_background_mode==="solid";
  return <div className="overflow-hidden rounded-2xl border border-white/15 bg-white shadow-xl">
    <div className="relative flex h-32 items-end bg-cover bg-center p-3" style={{backgroundColor:design.header_background_color,backgroundImage:design.banner_url?"linear-gradient(0deg,rgba(0,0,0,.55),transparent),url("+JSON.stringify(design.banner_url)+")":"none"}}>
      <div className="flex items-end gap-2">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl" style={{backgroundColor:logoSolid?design.logo_background_color:"transparent"}}>
          {design.logo_url?<img src={design.logo_url} alt="" className="h-full w-full object-contain"/>:<span className="font-bold text-slate-700" style={{color:contrastText(logoSolid?design.logo_background_color:design.header_background_color)}}>{name?.charAt(0)||"L"}</span>}
        </div>
        <div><strong className="text-sm" style={{color:design.header_text_color}}>{name||"Sua loja"}</strong><p className="text-[9px] text-emerald-200">Aceitando pedidos</p></div>
      </div>
    </div>
    <div className="space-y-3 p-3" style={{background:design.page_background_color}}>
      {design.welcome_message&&<p className="rounded-lg p-2 text-[10px]" style={{background:design.welcome_background_color,color:design.welcome_text_color}}>{design.welcome_message}</p>}
      <p className="rounded-md px-2.5 py-1.5 text-xs font-bold" style={{background:design.category_background_color,color:design.category_text_color}}>Salgados e sanduíches</p>
      <div className={grid?"grid grid-cols-2 gap-2":"space-y-2"}>
        {[1,2].map(i=><div key={i} className={grid?"overflow-hidden rounded-lg border border-slate-200 bg-white":"flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2"}>
          <div className={grid?"h-16 w-full bg-gradient-to-br from-amber-100 to-orange-300":"h-12 w-12 shrink-0 rounded-md bg-gradient-to-br from-amber-100 to-orange-300"}/>
          <div className={"min-w-0 flex-1 "+(grid?"p-2":"")}><p className="truncate text-[10px] font-semibold text-slate-800">{i===1?"Coxinha":"Salgado especial"}</p><p className="mt-0.5 text-[10px] font-bold" style={{color:design.primary_color}}>R$ 8,00</p><span className="mt-1 inline-block rounded-md px-2 py-1 text-[9px] font-bold" style={{background:design.primary_color,color:text}}>Pedir</span></div>
        </div>)}
      </div>
    </div>
  </div>;
}

export default function StorefrontDesignPanel({organizationId,currentUser,profile}){
  const cache=useQueryClient();
  const [form,setForm]=useState(null);
  const [uploading,setUploading]=useState("");
  const [saving,setSaving]=useState(false);
  const membership=useQuery({
    queryKey:["availability-owner",organizationId,currentUser?.email],
    enabled:Boolean(organizationId&&currentUser?.email&&currentUser?.role!=="admin"),
    queryFn:async()=>asArray(await base44.entities.TenantMembership.filter({
      organization_id:organizationId,user_email:String(currentUser.email).toLowerCase(),access_role:"owner",active:true
    },{limit:2})),
    staleTime:120000,
  });
  const canEdit=currentUser?.role==="admin"||Boolean(membership.data?.length);
  useEffect(()=>{
    setForm(profile?.id?effectiveStorefrontDesign(profile):null);
  },[profile?.id,profile?.updated_date]);
  const formValid=useMemo(()=>form?Object.keys(STOREFRONT_DEFAULTS).every(key=>!key.endsWith("_color")||HEX_COLOR.test(form[key])):false,[form]);
  const update=(key,value)=>setForm(prev=>prev?{...prev,[key]:value}:prev);
  const save=async()=>{
    if(!canEdit||!form||!profile||saving||uploading)return;
    if(!formValid){toast.error("Confira os códigos das cores. Utilize #RRGGBB.");return;}
    setSaving(true);
    try{
      const res=await base44.functions.invoke("manageStoreBranding",{
        organization_id:organizationId,
        expected_updated_date:profile.updated_date,
        design:form,
      });
      if(res.data?.ok!==true)throw new Error(res.data?.error||"Alteração não confirmada.");
      await cache.invalidateQueries({queryKey:["store-profile",organizationId]});
      toast.success("Aparência do cardápio salva para sua empresa.");
    }catch(err){toast.error(errorText(err));}
    finally{setSaving(false);}
  };
  if(!profile?.id)return <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-xs text-amber-200">Cadastre e salve a loja para personalizar o cardápio.</div>;
  if(!form)return <div className="py-8 text-center text-xs text-slate-500">Carregando aparência...</div>;

  const disabled=!canEdit||saving||Boolean(uploading);
  return <section id="design-cardapio" className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.035] p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><div className="flex items-center gap-2"><Palette className="h-5 w-5 text-pink-300"/><h2 className="text-base font-bold text-white">Design do cardápio</h2></div>
        <p className="mt-1 text-xs leading-5 text-slate-400">Personalize a aparência do seu delivery e cardápio da mesa. As duas páginas usam a mesma identidade.</p>
      </div>
      <button disabled={disabled||!formValid} onClick={save} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"><Save className="h-4 w-4"/>{saving?"Salvando...":"Salvar aparência"}</button>
    </div>
    {!canEdit&&<p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">Somente o proprietário da empresa ou administrador pode salvar alterações.</p>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-5">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Imagens da loja</h3>
          <FileUpload label="Capa do cardápio" field="banner_url" shape="cover" value={form.banner_url} onChange={v=>update("banner_url",v)} uploading={uploading} setUploading={setUploading} disabled={disabled} helper="Foto horizontal (ideal 1600 × 600 px). PNG, JPG ou WebP, até 8 MB."/>
          <FileUpload label="Logotipo" field="logo_url" shape="logo" value={form.logo_url} onChange={v=>update("logo_url",v)} uploading={uploading} setUploading={setUploading} disabled={disabled} helper="Imagem quadrada (ideal 512 × 512 px). Para transparência real, envie PNG com fundo transparente."/>
          <div className="rounded-xl border border-white/10 p-3"><p className="text-xs font-semibold text-slate-200">Como exibir o logotipo?</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[{id:"transparent",name:"Sem fundo"},{id:"solid",name:"Com fundo"}].map(opt=><button type="button" key={opt.id} disabled={disabled} aria-pressed={form.logo_background_mode===opt.id} onClick={()=>update("logo_background_mode",opt.id)} className={"min-h-10 rounded-xl border px-3 text-xs font-semibold disabled:opacity-40 "+(form.logo_background_mode===opt.id?"border-cyan-300 bg-cyan-300/10 text-cyan-100":"border-white/10 bg-black/20 text-slate-400")}>{opt.name}</button>)}
            </div>
            {form.logo_background_mode==="solid"&&<div className="mt-3"><ColorInput title="Cor de fundo do logotipo" value={form.logo_background_color} disabled={disabled} onChange={v=>update("logo_background_color",v)}/></div>}
            <p className="mt-2 text-[11px] leading-4 text-slate-500">“Sem fundo” não remove automaticamente o fundo da foto. Use um PNG transparente para esse efeito.</p>
          </div>
          <FileUpload label="Imagem de fundo do cardápio (opcional)" field="page_background_url" shape="cover" value={form.page_background_url} onChange={v=>update("page_background_url",v)} uploading={uploading} setUploading={setUploading} disabled={disabled} helper="Imagem decorativa discreta; o sistema mantém os cartões e textos legíveis. Até 8 MB."/>
        </div>
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Escolha o layout dos produtos</h3>
          <div className="grid grid-cols-2 gap-2">
            {[{id:"list",label:"Layout 1 · Lista",note:"Produto e informações lado a lado",Icon:List},
              {id:"grid",label:"Layout 2 · Grade",note:"Fotos em destaque, duas colunas",Icon:LayoutGrid}].map(({id,label,note,Icon})=><button type="button" key={id} disabled={disabled} onClick={()=>update("menu_layout",id)} aria-pressed={form.menu_layout===id} className={"relative min-h-28 rounded-xl border p-3 text-left transition disabled:opacity-50 "+(form.menu_layout===id?"border-cyan-300 bg-cyan-400/10":"border-white/10 bg-[#111824] hover:bg-white/5")}>
              <div className="flex items-center justify-between gap-1"><Icon className="h-5 w-5 text-slate-200"/>{form.menu_layout===id&&<Check className="h-4 w-4 text-cyan-300"/>}</div>
              <p className="mt-3 text-xs font-bold text-white">{label}</p><p className="mt-1 text-[11px] leading-4 text-slate-400">{note}</p>
            </button>)}
          </div>
        </div>
        <div className="space-y-4">
          {colorSets.map(section=><div key={section.title} className="rounded-xl border border-white/10 p-3">
            <h3 className="mb-3 text-sm font-semibold text-white">{section.title}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {section.items.map(([field,label])=><ColorInput key={field} title={label} value={form[field]} disabled={disabled} onChange={v=>update(field,v)}/>)}
            </div>
          </div>)}
          <label className="block text-xs font-semibold text-slate-300">Texto de boas-vindas (opcional)
            <textarea maxLength={180} rows={2} disabled={disabled} placeholder="Ex.: Bem-vindo! Escolha seus sabores favoritos." value={form.welcome_message} onChange={e=>update("welcome_message",e.target.value)} className={input+" resize-none"}/>
            <span className="mt-1 block text-right text-[10px] font-normal text-slate-500">{form.welcome_message.length}/180 caracteres</span>
          </label>
        </div>
      </div>
      <div className="min-w-0">
        <div className="sticky top-4 space-y-3"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-white">Prévia do cardápio</h3><span className="text-[10px] text-slate-400">Antes de salvar</span></div>
          <Preview design={form} name={profile.display_name}/>
          <button type="button" disabled={disabled} onClick={()=>setForm(effectiveStorefrontDesign(profile))} className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 text-xs font-semibold text-slate-300 disabled:opacity-40"><RotateCcw className="h-4 w-4"/>Descartar alterações</button>
          <button type="button" onClick={()=>window.open(window.location.origin+"/"+(profile.public_slug||profile.slug),"_blank","noopener,noreferrer")} className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 text-xs font-semibold text-slate-200"><ExternalLink className="h-4 w-4"/>Ver cardápio completo</button>
        </div>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4"><p className="max-w-xl text-[11px] leading-5 text-slate-400">As alterações são independentes do estoque, dos preços, dos pedidos e do PDV. Nenhuma nova configuração aparece ao público até salvar.</p>
      <button disabled={disabled||!formValid} onClick={save} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-5 text-xs font-bold text-slate-950 disabled:opacity-40"><Save className="h-4 w-4"/>{saving?"Salvando...":"Salvar aparência"}</button>
    </div>
  </section>;
}

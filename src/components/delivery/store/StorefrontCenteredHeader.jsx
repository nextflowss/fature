import {Image} from "@/components/ui/image";

export default function StorefrontCenteredHeader({design,name,compact=false,children}){
  return <header>
    <div className={"relative flex items-center justify-center overflow-hidden "+(compact?"h-36":"h-48 sm:h-60")} style={{backgroundColor:design.header_background_color}}>
      {design.banner_url&&<Image src={design.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover"/>}
      <div className={"relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-transparent shadow-lg "+(compact?"h-24 w-24":"h-32 w-32 sm:h-40 sm:w-40")}>
        {design.logo_url?<Image src={design.logo_url} alt={name} fittingType="fit" loading="eager" className="h-full w-full rounded-full object-contain"/>:<span className="text-3xl font-bold" style={{color:design.header_text_color}}>{name?.charAt(0)||"L"}</span>}
      </div>
    </div>
    <div className="px-4 pt-4 text-center" style={{backgroundColor:design.page_background_color}}>
      <h1 className={compact?"text-sm font-bold":"text-lg font-bold"} style={{color:design.category_text_color,backgroundColor:design.category_background_color,borderRadius:"0.5rem",padding:"0.375rem"}}>{name}</h1>
      {children}
    </div>
  </header>;
}
// Shared presentation defaults; no merchant profile or other tenant is mutated.
export const STOREFRONT_DEFAULTS = Object.freeze({
  primary_color: "#0ea5e9",
  accent_color: "#dc4e76",
  header_background_color: "#132c3d",
  header_text_color: "#ffffff",
  logo_background_mode: "solid",
  logo_background_color: "#ffffff",
  category_background_color: "#f8fafc",
  category_text_color: "#0f172a",
  welcome_message: "",
  welcome_background_color: "#f1f5f9",
  welcome_text_color: "#0f172a",
  page_background_color: "#f8fafc",
  page_background_url: "",
  menu_layout: "list",
  logo_url: "",
  banner_url: "",
});
export const COLOR_FIELDS = Object.freeze([
  "primary_color", "accent_color", "header_background_color", "header_text_color",
  "logo_background_color", "category_background_color", "category_text_color",
  "welcome_background_color", "welcome_text_color", "page_background_color",
]);
export const BRANDING_FIELDS = Object.freeze([...COLOR_FIELDS,
  "logo_background_mode", "welcome_message", "page_background_url", "menu_layout",
  "logo_url", "banner_url"
]);
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export function effectiveStorefrontDesign(profile = {}) {
  const input = profile || {};
  const out = /** @type {Record<string, any>} */ ({ ...STOREFRONT_DEFAULTS });
  for (const key of COLOR_FIELDS) if (typeof input[key] === "string" && HEX_COLOR.test(input[key])) out[key] = input[key];
  for (const key of ["logo_url","banner_url","page_background_url"]) {
    if (typeof input[key] === "string") out[key] = input[key];
  }
  if (typeof input.welcome_message === "string") out.welcome_message = input.welcome_message.slice(0, 180);
  if (["solid","transparent"].includes(input.logo_background_mode)) out.logo_background_mode = input.logo_background_mode;
  if (["grid","list"].includes(input.menu_layout)) out.menu_layout = input.menu_layout;
  return out;
}
// WCAG relative luminance of opaque six-digit sRGB colors.
export function relativeLuminance(color) {
  const channels = [1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
    .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
  return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
}
export function contrastRatio(fg,bg) {
  if(!HEX_COLOR.test(fg||"")||!HEX_COLOR.test(bg||""))return 0;
  const a=relativeLuminance(fg),b=relativeLuminance(bg);
  return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
}
export function contrastText(bg) {
  if(!HEX_COLOR.test(bg||""))return "#ffffff";
  const dark=contrastRatio("#0f172a",bg),light=contrastRatio("#ffffff",bg);
  if(dark>=4.5&&dark>=light)return "#0f172a";
  if(light>=4.5)return "#ffffff";
  // Black and white together always offer at least 4.5:1 on opaque sRGB.
  return "#000000";
}
export function readableBrandText(preferred,bg) {
  return contrastRatio(preferred,bg)>=4.5?preferred:contrastText(bg);
}

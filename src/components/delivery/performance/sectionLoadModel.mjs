// Own operational data only.
export const CORE_DATA_SECTIONS=Object.freeze(["overview","finance"]);
export function needsCoreData(section){return CORE_DATA_SECTIONS.includes(section);}
export function activeSubscriptions(section){return section==="finance"?["NativeOrder","PosSale","Payable"]:section==="overview"?["NativeOrder","PosSale"]:[];}

export function sectionDataKey(organizationId, section, range = {}) {
  return ["flowcontrol-data", organizationId, section, "fature-native-v1", range.start || "", range.end || "", range.all_history ? "all" : "range"];
}

export function getClientNetworkHints(nav) {
  // Network Information API is optional (Safari/Firefox do not always expose it).
  const connection = nav?.connection || nav?.mozConnection || nav?.webkitConnection || {};
  return {online: nav?.onLine !== false, saveData: connection.saveData === true, effectiveType: String(connection.effectiveType || "")};
}

export function shouldWarmSection(options = {}) {
  return Boolean(options.organizationId && options.ready && options.visible !== false
    && options.online !== false && !options.saveData && !["slow-2g", "2g"].includes(options.effectiveType));
}

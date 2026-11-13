// Back-office data loads must be isolated from independent operational pages.
// Order board has its own paginated live feed; the legacy history is opt-in.
export const CORE_DATA_SECTIONS = Object.freeze(["overview", "finance", "goals", "integration"]);

export function needsCoreData(section, legacyOrdersVisible = false) {
  return CORE_DATA_SECTIONS.includes(section) || (section === "orders" && legacyOrdersVisible);
}

const SECTION_SUBSCRIPTIONS = Object.freeze({
  overview: ["Store", "InstaOrder", "OrderStateSnapshot", "OrderStatusHistory", "OperationGoal"],
  orders: ["Store", "InstaOrder", "OrderItem", "OrderPayment", "OrderStatusHistory", "OrderStateSnapshot"],
  finance: ["Store", "InstaOrder", "OrderPayment", "OrderStatusHistory", "Payable"],
  goals: ["Store", "InstaOrder", "Payable", "OperationGoal"],
  integration: ["Store", "InstaOrder", "OrderItem", "OrderPayment", "WebhookEvent", "OrderStatusHistory", "OrderStateSnapshot", "IntegrationCredential"],
  analytics: ["InstaOrder"],
});

export function activeSubscriptions(section, legacyOrdersVisible = false) {
  if (section === "orders" && !legacyOrdersVisible) return [];
  return SECTION_SUBSCRIPTIONS[section] || [];
}

export function sectionDataKey(organizationId, section, range = {}) {
  return ["flowcontrol-data", organizationId, section, range.start || "", range.end || "", range.all_history ? "all" : "range"];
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

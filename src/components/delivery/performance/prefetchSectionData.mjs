import { sectionDataKey, shouldWarmSection } from "./sectionLoadModel.mjs";

const WARMABLE = new Set(["orders", "finance", "goals"]);

/**
 * In-memory, per-tenant speculative data loading.
 * Fails silently: the actual page keeps its canonical, error-reporting query.
 * Never persists customer data to localStorage or a shared global cache.
 */
export async function prefetchSectionData({
  queryClient, invoke, organizationId, section, range = {}, visible = true,
  online = true, saveData = false, effectiveType = "",
}) {
  if (!WARMABLE.has(section) || !shouldWarmSection({organizationId, ready:true, visible, online, saveData, effectiveType})) return false;
  const key = sectionDataKey(organizationId, section, range);
  if (queryClient.getQueryData(key)) return true;
  try {
    await queryClient.prefetchQuery({
      queryKey:key,
      staleTime:45000,
      gcTime:900000,
      queryFn:async()=>{
        const response = await invoke("getDeliverySectionData", {section,organization_id:organizationId,...range});
        if (response?.data?.ok) return response.data;
        throw new Error("Prefetch unavailable");
      },
    });
    return Boolean(queryClient.getQueryData(key));
  } catch {
    return false;
  }
}

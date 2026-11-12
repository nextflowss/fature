import {useQuery} from "@tanstack/react-query";
import {base44} from "@/api/base44Client";
import {ALL_PERMISSIONS,EMPTY_PERMISSIONS} from "./teamPermissions.mjs";
export function useTenantPermissions(organizationId,currentUser){
  const superAdmin=currentUser?.role==="admin";
  const query=useQuery({
    queryKey:["tenant-permissions",organizationId,currentUser?.email],
    enabled:Boolean(organizationId&&currentUser?.email&&!superAdmin),
    queryFn:async()=>{
      const response=await base44.functions.invoke("getMyDeliveryPermissions",{organization_id:organizationId});
      if(response.data?.ok!==true)throw new Error(response.data?.error||"Permissões indisponíveis.");
      return response.data;
    },
    staleTime:10000,refetchInterval:30000,refetchOnWindowFocus:true,retry:1,
  });
  const permissions=superAdmin
    ?{...ALL_PERMISSIONS,can_manage_team:true,can_edit_store:true}
    :query.data?.permissions||{...EMPTY_PERMISSIONS,can_manage_team:false,can_edit_store:false};
  return {permissions,role:superAdmin?"admin":query.data?.role||"",loading:!superAdmin&&query.isLoading,error:query.error,refresh:query.refetch};
}

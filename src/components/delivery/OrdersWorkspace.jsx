import OrdersBoard from "@/components/delivery/orders/OrdersBoard";
import OnlineChannelControl from "@/components/delivery/store/OnlineChannelControl";
export default function OrdersWorkspace({selectedOrganization,currentUser,onOpenPos}){
  return <section className="space-y-3"><OnlineChannelControl organizationId={selectedOrganization} currentUser={currentUser} compact/><OrdersBoard organizationId={selectedOrganization} currentUser={currentUser} onOpenPos={onOpenPos}/></section>;
}

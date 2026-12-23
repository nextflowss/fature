// Test-only entry point: real presentation components, no real backend.
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import OrdersBoard from "../../src/components/delivery/orders/OrdersBoard.jsx";
import IntegrationsWorkspace from "../../src/components/delivery/IntegrationsWorkspace.jsx";
import StorefrontProductCard from "../../src/components/delivery/store/StorefrontProductCard.jsx";
import "../../src/index.css";
const mode=new URLSearchParams(location.search).get("case");
const staff=mode==="denied";
const user={role:staff?"user":"admin",email:"visual-fixture@example.invalid"};
const query=new QueryClient({defaultOptions:{queries:{retry:false,refetchInterval:false}}});
createRoot(document.getElementById("root")).render(<QueryClientProvider client={query}><main style={{padding:8,background:"#0d1016",minHeight:"100vh",color:"#fff"}}>
 <div data-testid="integrations"><IntegrationsWorkspace organizationId="fature-lab-visual" currentUser={user} agentActive={mode!=="disabled"}/></div>
 <div data-testid="board" style={{marginTop:16}}><OrdersBoard organizationId="fature-lab-visual" currentUser={user} onOpenPos={()=>{}}/></div>
 <div data-testid="storefront" style={{maxWidth:360,marginTop:16}}><StorefrontProductCard product={{id:"visual-p",name:"Produto fictício",price:20,available:true}} primaryColor="#0ea5e9" onOrder={()=>{}}/></div>
</main></QueryClientProvider>);

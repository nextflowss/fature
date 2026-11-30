import React from "react";
import {createRoot} from "react-dom/client";
import {BrowserRouter,Routes,Route} from "react-router-dom";
import StoreMenu from "@/pages/StoreMenu";
import Operator from "./operator.jsx";
import "@/index.css";
createRoot(document.getElementById("root")).render(<BrowserRouter><Routes>
 <Route path="/" element={<main style={{padding:24}}><h1>Faturê — laboratório independente</h1><p>Abra o link de uma loja fictícia. Esta versão não recebe pedidos comerciais reais.</p></main>}/>
 <Route path="/operacao" element={<Operator/>}/>
 <Route path="/:slug" element={<StoreMenu/>}/>
 <Route path="/:slug/mesa" element={<StoreMenu mode="table"/>}/>
</Routes></BrowserRouter>);

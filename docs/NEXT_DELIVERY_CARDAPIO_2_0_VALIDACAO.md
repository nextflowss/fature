# Next Delivery 2.0 - Cardápio e complementos (implementação incremental)

## Escopo entregue no código
- Manter Dashboard, Metas, pedidos InstaDelivery, webhook, MCP e histórico anteriores intactos.
- Cadastro de listas reutilizáveis de complementos (ComplementGroup), vinculação a produtos, mínimos/máximos, valores, pausa de listas/opções e controle de acesso por empresa.
- Cardápio público com customização, preços estimados, observação, quantidade e carrinho com linhas distintas.
- PDV utilizando listas de complementos, preservando as escolhas em comandas.
- Em Pedidos, mostrar os complementos e as observações das linhas.
- Gerenciamento da produção no PDV diferencia linhas com complementos diferentes e mantém envios incrementais de itens.
- createNativeOrder: preço recalculado a partir do banco, verificação de pertencimento da lista ao produto, opções ativas, regras de seleção, limites de quantidade e saldo informado.
- Chave de tentativa client_request_id: filtro de repetição após persistência, além de bloqueio de cliques duplicados na UI.
- getPublicMenu passa o slug da loja (necessário ao checkout) e os complementos ativos.
- Não alterar diretamente integrações e pagamentos existentes.

## Segurança
- A nova entidade ComplementGroup permite leitura restrita à organização (ou admin) e escrita de admin.
- getPublicMenu e createNativeOrder acessam dados restritos ao organization_id da StoreProfile identificada.
- Valores enviados pelo navegador não participam do cálculo de preço do pedido nativo.
- Todo pedido personalizado guarda os complementos escolhidos como snapshot.
- Os webhooks e credenciais atuais do InstaDelivery foram preservados.
- Nenhum registro real foi criado, excluído ou migrado nesta entrega.

## Evidências executadas
- node --test tests/catalog-pricing.test.mjs: PASSOU (10 testes).
- npm run lint: PASSOU.
- npm run build: PASSOU.
- esbuild para getPublicMenu, createNativeOrder e manageKitchen: PASSOU (parse/bundle).
- npm run typecheck: NÃO PASSOU (124 erros de tipagem preexistentes em outros arquivos do app; antes da alteração eram 135). Não há erros reportados nos componentes novos/alterados no relatório final.
- deno check --cached-only: NÃO EXECUTÁVEL no sandbox devido a pacote npm:@base44/sdk@0.8.x ausente no cache local. Parser do esbuild passou, mas não substitui teste real do backend.

## Pendente (NO-GO para produção)
- Teste end-to-end com loja de homologação, login autorizado, pedidos reais/simulados sem faturamento real, multi-tenant, reenvio, erros de rede, navegação iPhone e dois operadores simultâneos.
- Reserva/baixa transacional de estoque NÃO implementada. Há verificação de saldo sem decremento automático.
- Deduplicação por chave NÃO é garantia distribuída de exatamente uma gravação sob corrida entre instâncias; considerar chave única/controle transacional do backend.
- PDV ainda utiliza precificação/fechamento calculados no cliente (fluxo anterior); revalidar no servidor antes de produção com pagamento real.
- Não foram implementados nesta etapa: variações/combos avançados, ficha técnica/CMV, caixa completo, importação histórica, integração WhatsApp Nex IA e atualização multicanal de Dashboard/Metas.
- Verificar RLS dos módulos legados, e atualizar regras sem abrir leitura/escrita entre empresas.
- Não publicar automaticamente sem evidência dos cenários acima.

## Reversão
- Ponto de restauração pré-Cardápio 2.0 criado no Base44.
- Em uma reversão, restaurar o checkpoint anterior. Evitar remover dados já criados de ComplementGroup após o primeiro uso; tratar migração e backup explicitamente.

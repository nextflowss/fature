# Next Delivery - Painel de Pedidos 2.0

## Modo e objetivo
Implementacao direta no Base44 existente, seguindo os prints InstaDelivery como referencia de organizacao e leitura. Preservar Dashboard, Metas, dados e integracao externa.

## Entregue
- Tela principal com Recebidos / Aceitos / Prontos em tres colunas e visualizacoes Saiu, Entregues, Entregues Mesas, Cancelados e Sem Status.
- Cores e cartoes compactos, filtros hoje/ontem/agendados/todos, modalidade, origem, busca por nome/id, mesa e paginacao real.
- Cards com ID, cliente, origem, pagamento, contato, valor, horario, endereco, acoes, itens, complementos, observacoes e totais.
- Leitura de NativeOrder, PosSale e InstaOrder. Dados de OrderItem do fornecedor consultados em detalhes/impressao por organization_id e store_id quando conhecido.
- Abas para fila detalhada e historico InstaDelivery preservadas.
- Atualizacao de etapas via manageKitchen com controle concorrente e horario de status; delivery passa por Saiu e retirada conclui direto.
- Pagamento/cancelamento para pedidos nativos via manageBoardOrder, exclusivo admin, verificacao de status e motivo para cancelamento.
- Whatsapp com mensagem pre-preenchida para envio manual, resumo copiavel, impressao ao clicar, atalho para PDV.
- Pedidos do InstaDelivery continuam somente leitura. Webhook e MCP preservados.
- NativeOrder update RLS restrito a admin; leitura vinculada a organizacao.

## Testes e evidencias
- node --test tests/orders-transitions.test.mjs tests/orders-board.test.mjs tests/catalog-pricing.test.mjs : 28 de 28 PASSARAM.
- npm run lint : PASSOU.
- npm run build : PASSOU.
- esbuild parse backend : PASSOU.
- npm run typecheck : FALHOU com 124 erros antigos, sem novas falhas nos arquivos desta entrega; baseline tambem 124.
- Consulta de exemplo de status real de InstaOrder : REALIZADA sem alterar registros.
- Testes E2E logados, iPhone real, impressora termica, perfis distintos, concorrencia, pagamentos reais: NAO EXECUTADOS.

## Limites
- Status 3 da integracao InstaDelivery permanece Pronto, conforme mapeamento atual. Nao inventar Entregue sem evento confirmado.
- Whatsapp nao dispara mensagens automaticamente e Link/resumo nao e link publico de rastreamento.
- Recursos de estorno, nota fiscal, fidelidade/pontos, edicao de itens de pedidos finalizados e mensagens automaticas nao implementados.
- Metricas calculadas de pedidos nativos consultados e com horarios conhecidos; sem dados, mostra indefinido.
- PDV com multiplos lotes: acao granular mantida na fila detalhada.
- Alteracoes do sandbox sincronizam com Base44; NAO declarar pronto para producao antes de validar perfis/RLS, operacao real e conciliacao.

## Rollback
Checkpoint criado antes da alteracao: Antes do novo painel de Pedidos inspirado no InstaDelivery. Restaurar via Base44 sem apagar registros sem backup.

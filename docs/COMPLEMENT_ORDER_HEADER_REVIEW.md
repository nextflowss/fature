# Ajustes diretos — 12/11/2026

Implementação parcial do pedido de correspondência com InstaDelivery Dgustar.

- ComplementSequence mantém sort_order dentro dos grupos regulares e upsell, colocando upsells por último. Compartilhado pelo PDV e cardápio. Identificação por nome contendo palavra upsell ou is_upsell explícito.
- Cabeçalho: logo maior sobre a borda inferior do banner, transparência preservada e overlay escuro removido.
- Referência observada no navegador autenticado: Layout 2 selecionado, botão Pedir desativado; cores dc4e76 e ffffff.
- PDF lido para referências de sequência. Ainda NÃO conferida toda ordem individual dos registros existentes contra o PDF; nenhum dado do catálogo foi alterado.
- Testes: 123/123; lint e build aprovados. Validação visual do resultado, configuração de layout/Pedir e comparação completa de grupos pendentes.
- Builder anterior pausado em exec_tool; alterações desta entrega feitas diretamente via edit_file.
- Não publicado. Rollback: checkpoint 6af613b4f22d56d84bde85a0, preferir reversão dos arquivos desta entrega se houver trabalho posterior.

# Faturê — desempenho, lote 01

Baseline: 6b42ebc53a3faa31de80a9f24348aacb75f8641c, PR #41 (CI 452/452, lint/build aprovados, run 46269582032).
Playbook: refactor, modo implementação isolada; sem mudanças na main, no banco, nos provedores ou em valores de vendas.

## Causas verificadas em código
- O hover/foco de navegação podia iniciar a leitura de todo o histórico financeiro, inclusive sem entrada na tela; a tela ainda exigia refetch ao montar. FinancePanel era importado no bundle do Dashboard.
- Filtro de hoje em Pedidos criava até 2N+1 objetos Intl.DateTimeFormat em N registros válidos; dinheiro e relógio também recriavam formatadores. Contagens percorriam a lista para cada status.
- PDV e mesas nativas invalidavam a consulta em cada evento; debounce de pedidos/relatórios/financeiro podia adiar indefinidamente com fluxo contínuo.
- PDV consultava StoreProfile com chave de cache diferente do Dashboard, embora ambas buscassem o mesmo perfil por empresa.

## Mudança
- Aquecer somente JavaScript no hover. FinancePanel lazy; consulta financeira continua obrigatória na entrada e ao receber eventos. Nenhum total é presumido a partir de cache obsoleto.
- Reutilizar formatadores com o fuso padrão existente; calcular data de referência e busca uma vez, manter filtros/status e contar em uma passada.
- Lotes de invalidação de 250/350 ms com janela fixa, limpeza ao sair/trocar de empresa. Eventos sem tenant explícito mantêm a atualização conservadora. Polling original e invalidações explícitas após gravações preservados.
- PDV reutiliza a chave store-profile por empresa; edição da loja invalida apenas a empresa alterada. Nenhuma alteração de permissão ou escopo de leitura.

## Medição controlada
Teste de 50 eventos fictícios espaçados 10 ms: 2 chamadas de invalidação em vez de 50 chamadas imediatas (96% a menos nesse cenário, não uma medição de rede em produção).
Teste de 1.000 linhas fictícias: verificar igualdade do resultado do filtro de hoje, contagem de formatadores 2.001 -> 0 após inicialização, e latência informativa no runner. Cache com QueryClient real em memória. Testar isolamento, cancelamento, limites de data, polling e montagem lazy.

## Gate e rollback
CI completo obrigatório; tempo real de carregamento, latência do Base44, consumo real, dispositivos e carga concorrente não medidos. Continuam pendentes a otimização segura da consulta financeira histórica e a paginação dos relatórios, dependentes de validação do SDK em laboratório. Nenhuma variável de ambiente nova. Reversão por revert deste commit. Sem merge/deploy. Agentes independentes não executados.

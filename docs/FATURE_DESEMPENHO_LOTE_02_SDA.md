# Faturê — desempenho lote 02 e aviso do CI

Baseline: 435eb4685ceca3cbb302c68715d72fb002edd7b2, run 46270103812: 459/459 testes, lint e build aprovados. Benchmark anterior de 1000 pedidos: 182,67 ms vs 6,79 ms, 666 registros idênticos; 50 eventos -> 2 invalidações na simulação.

## Avisos
- GitHub Actions: checkout e setup-node v4 executavam runtime Node20 descontinuado. Atualizados para v5 (runtime interno Node24), mantido Node22 do projeto; checkout sem persistência de credenciais. Nome do workflow atualizado para Faturê.
- VITE_BASE44_APP_ID ausente no CI: build é verificação estática, não publicação; não inserir identificador real ou segredo no repositório público. Avisos transitivos punycode, url.parse e lodash.isequal ficam para revisão de dependências, não são mascarados. 
- Referências: https://github.com/actions/checkout e https://github.com/actions/setup-node; https://docs.base44.com/developers/references/sdk/docs/type-aliases/entities (filter posicional e fields).

## Financeiro e relatório
- Tamanho de página do financeiro 200 -> 500, com limite total de 20.000 por entidade, validação de escopo, duplicidade e tamanho da resposta. Exemplo sintético de 2.001 registros: 11 -> 5 requisições. Visão geral usa projeção de campos de recebimento, sem itens/cliente; Financeiro preserva detalhes e Payable integral para recorrências.
- Relatório PDV não para silenciosamente na primeira página de 1.000. Usa leitor paginado e erro explícito; não exporta PDF parcial após erro. Lista continua limitada às 50 vendas mais recentes, PDF inclui a consulta completa. Regra de seleção de vendas concluídas e filtros locais preservados.
- Filtros de data no servidor não foram habilitados: dependem de prova com SDK instalado e dados de laboratório, incluindo registros pagos sem paid_at, recorrências, datas antigas e paginação sob concorrência. Não mudar esses contratos por suposição.
- Não se mede latência real da API, payload real ou desempenho em celulares neste lote. Offset pode sofrer alterações concorrentes; duplicatas são rejeitadas, mas snapshot consistente/cursor requer homologação.

## Gate
CI do novo commit, provas sintéticas e revisão; sem alterar main, variáveis de ambiente, schemas, dados, integrações ou produção. Sem agentes independentes. Rollback por revert do commit.

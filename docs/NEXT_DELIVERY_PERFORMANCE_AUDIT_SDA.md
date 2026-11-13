# SDA — Auditoria e otimização de desempenho do Next Delivery

Data: 2026-11-12 / auditoria com código atual no sandbox
App: Next Delivery `6a98364ab4ca69fd47ed8b20`
Modo: Implementação incremental com avaliação de riscos
Checkpoint de retorno anterior: `6af662a710cf3508c606f502`, commit `c016a55af8beb4d1c70cd7116943061ca71daef8`

## Escopo e critérios
Objetivo do proprietário: diminuir atrasos e telas travadas, reduzir o carregamento especialmente no celular, pré-carregar com inteligência os dados frequentes, preservar totalmente pedidos, estados, pagamentos, lojas e integração.
Protocolo SDA: priorizar integridade/segurança, preservar negócios, tratar gargalos no código, regressões, evidências, rollback.

## Baseline confirmado
- Baseline: `node --test tests/*.test.mjs` = 178 PASS, 0 FAIL; lint e build PASS.
- Typecheck baseline falhou com 123 erros preexistentes.
- Vite build antes: um arquivo JS principal de aproximadamente **1.8 MB**, antes de compressão de rede.
- POS Reports importava jsPDF estaticamente, criando um bloco carregado junto com o relatório de aproximadamente **397 KB**.
- O Dashboard assinava 11 entidades Base44 em qualquer seção, embora o cardápio, PDV e Nex usem fontes próprias.
- Após primeira renderização, pré-carregava Pedidos, Financeiro e Metas em paralelo com intervalos de 180ms e 360ms, disputando recursos com a tela principal.
- Seção Pedidos buscava o agregado histórico em `dataQuery` mesmo quando usuário só precisava do painel operacional de pedidos.
- Para Metas, resultados vazios legítimos de pedidos, despesas ou metas eram confundidos com dados ausentes e forçavam até 3 fallback queries muito grandes (até 5000 pedidos).
- Fallback de coleção no Dashboard usava `.list()`, permitindo buscar dados de escopo global antes de filtrar localmente; não há evidência de vazamento real, porém é ineficiente e deve ser filtrado por tenant na consulta.
- Consulta de backend InstaOrder mascarava falha de serviço com `catch(() => [])`, podendo levar à exibição de zero indevido.
- Componentes calculavam DateTimeFormat em loops de históricos grandes.
- Não foi executado perfil de desempenho com usuário autenticado em um navegador real nem medido tempo HTTP. Pesos dos bundles são medidas válidas de build, não equivalem a LCP/TBT.

## Correções implementadas
1. **Divisão de código na entrada**: `App.jsx` usa `React.lazy` e `Suspense` para carregamento progressivo de rota. Landing pública, pesquisa, cardápio público e backoffice são carregados somente quando abertos. `ProtectedApp.jsx` contém AuthProvider + Dashboard/Login privados, retirando a maior parte das dependências administrativas do bundle inicial.
2. **Lazy loading das páginas administrativas**: módulos de Pedidos, PDV, Cardápio, Nex, Configurações, Integrações, Relatório PDV, Cozinha carregados conforme navegação. Fallback com estado de carregamento.
3. **Consulta histórica só quando necessária**: o painel operacional Pedidos não depende de `getDeliverySectionData`; a aba `InstaDelivery · histórico` solicita o agregado quando aberta. PDV, Cardápio, Configurações, Nex, Cozinha, Análises e relatórios independentes não ficam bloqueados pela consulta global do Dashboard.
4. **Pré-carregamento com limites**: removido preload de 3 agregados históricos após abertura. Um `StoreProfile` de baixo custo é carregado após primeira renderização/idle, somente com app online, visível, sem saveData e conexão que não seja 2G. Ao passar/focar em Financeiro/Metas, um pequeno atraso de 260 ms permite consultar e armazenar dados específicos da empresa; code chunks das demais páginas podem ser antecipados por intenção sem duplicar consultas.
5. **Cache isolado e com validade**: chave de ReactQuery inclui empresa, seção e período, e `placeholderData` só é reutilizado na mesma empresa e seção. Stale time da consulta histórica alterado para 45 segundos, GC para 15 minutos. Cache de sessão limpo no logout, e analytics em memória limpo na troca de empresa. Sem persistência de clientes no browser storage.
6. **Subscrever apenas o necessário**: a cada seção são assinadas apenas as entidades que podem alterá-la (até oito no painel de integração, cinco no overview; 0 extras globais para PDV/Nex/Cardápio), filtros tenant, coalescência de eventos 350 ms e suspende atualização de histórico enquanto a página está invisível. O próprio feed operacional continua com subscriptions e polling existentes para não atrasar pedidos.
7. **Fallback filtrado por tenant**: consultas diretas mudaram de `.list()` para `.filter({organization_id:selectedOrganization})` no Dashboard, evitando carregar dados alheios no cliente.
8. **Metas e dados vazios**: arrays vazios retornados corretamente pelo backend são tratados como válidos, sem recorrer a 3 queries extras. Falha no endpoint principal de pedidos não é silenciosamente convertida em array vazio; cliente pode usar fallback existente.
9. **Backend em paralelo**: consulta leve Store é iniciada antes de aguardar a consulta InstaOrder, depois sincronizada antes de responder, sem mudar totais ou escopo.
10. **Painel de PDV**: filtros de período reutilizam vendas buscadas em memória, sem novas consultas idênticas; eventos de venda só atualizam a empresa relevante e são coalescidos. Biblioteca jsPDF carregada somente após clicar em exportar, evitando bloquear abertura do relatório com PDF. Botão mostra progresso, impede duplo clique e informa falha de exportação.
11. **Renderização e formatação**: constante EMPTY_CORE_DATA estabiliza referências para cálculos memoizados; formatadores Intl de data/hora passam a ser criados uma vez por módulo, não por histórico.
12. **UX de erro/carregamento**: `LoadingState` avisa após 7 segundos e permite reabrir manualmente. `AppLoadBoundary` evita tela branca e oferece recarga segura, alertando sobre repetição de operação financeira. Não executa retentativa de pagamento automaticamente.

## Indicadores comparáveis (não são tempos reais)
- JS principal antes: cerca de 1.8 MB; após split de AuthProvider/rotas: **~288 KB** (arquivo gerado, antes de compressão), uma redução aproximada de **84% no peso desse arquivo**.
- Relatório PDV: ~397 KB carregados com jsPDF antes, **~16 KB de módulo do relatório** após lazy PDF; o chunk jsPDF (~382 KB) passa a ser solicitado somente na exportação.
- Total de assets JS/CSS no `dist/assets` continua perto de 2.3 MB; divisão diminui transferência por navegação, não reduz automaticamente o total combinado de todo o produto.
- Subscriptions globais do Dashboard antes: 11 em todas seções; após: 0 em páginas independentes e até 8 em páginas históricas, sem alterar as subscriptions específicas de pedidos/PDV.

## Validação final
- `node --test tests/*.test.mjs` **195 PASS, 0 FAIL**.
- `npm run lint` **PASS**.
- `npm run build` **PASS**.
- `esbuild base44/functions/getDeliverySectionData/entry.ts` **PASS**.
- `npm run typecheck` ainda apresenta **122 erros antigos preexistentes** (baseline 123; uma tipagem antiga de input checked foi ajustada). Erros TS de PosReportPanel identificados antes e depois sem aumento.
- 17 novos testes de performance (e regressões de import dinâmico) verificam isolamento por empresa, preload sob demanda e prevenção de 2G/saveData, estados de erro/carregamento, distinção de arrays vazios de falha, backend scoping e PDF sob demanda.
- Não houve ação de apagar/editar dados reais ou conexão de WhatsApp. Entidades, RLS, regras de pagamento, métricas e webhooks financeiros foram preservados.

## Pendências / riscos
- Não medi LCP, TBT, FPS, tempo real de inicialização, roundtrips HTTP nem memory profiling num celular autenticado; não afirmar % de melhoria real de velocidade.
- Pedidos operacionais mantêm polling a cada 20s mais eventos para segurança; reduzir o polling sem simular pedidos reais pode atrasar atendimento, então foi conscientemente preservado.
- Backend de overview ainda pode trazer históricos volumosos (até 5000 pedidos) quando necessário; futura etapa com agregação/paginação server-side exigirá validação contábil e de taxas por canal.
- Não foi testado o fluxo de exportar PDF em navegador real após lazy import; verificação até aqui é por build/teste estático.
- Não houve publicação manual em produção; arquivos escritos no sandbox da Base44 são sincronizados e prévia está disponível.
- Antes de publicar em produção: homologar login, Dashboard, Pedidos em tempo real, histórico InstaDelivery, Financeiro/Metas, troca de empresa, POS, Configurações, Nex, QR UAZAPI, cardápio/checkout e PDF em desktop e iPhone/Android.
- GO para validar prévia com usuário autenticado; NO-GO para afirmar melhorias de tempo real ou produção homologada sem teste visual/performance.

## Rollback
Retornar ao checkpoint anterior `6af662a710cf3508c606f502` se houver regressão crítica; preferir reversão cirúrgica do módulo afetado, evitando perder outras alterações posteriores.

# SDA — Sofia: núcleo do processador independente sem Base44

Data: 19/11/2026  
Modo: implementação isolada na PR #39 (`feat/sofia-external-bridge-clean-20261119`), ainda **sem deploy**.

## Pedido confirmado
Continuar a arquitetura já aprovada: serviço **TypeScript/Node.js + PostgreSQL externo + UAZAPI via HTTPS direto**. **Não alterar schemas, código, workflows, configurações, dados ou licenças do Base44**. Manter toda mudança na PR #39, sem integração na `main` até homologação.

## Baseline
A PR #39 possuía receptor de webhook text-only, verificação de token e tenant, deduplicação de eventos e cliente HTTP direto da UAZAPI; o evento ficava `pending` em `sofia_inbox`. Não existia consumidor independente.

## Escopo desta etapa
- `sql/002_durable_worker.sql`: schema adicional PostgreSQL próprio para cursor por contato, token UUID de claim, horário e classificação de término. Não contém comandos de alteração do Base44.
- `src/postgres.ts`: gravação atômica do inbox+cursor, transação de claim com `FOR UPDATE OF c SKIP LOCKED`, exclusão de contatos com `processing/uncertain/failed` existente, `maxBatch=15`, e finalização somente por token e conjunto de IDs corretos.
- `src/processor.ts`: interface independente `ExternalOrderEngine`; respeita silêncio de 3,2 segundos e só marca como processado com comprovante explícito. Falhas ambíguas/sem comprovante viram `uncertain` sem replay.
- `tests/sofia-external-worker.test.mjs`: contratos de fila, motor, ordem, erros, rollback, impossibilidade de sucesso sem comprovante e exclusão por conversa.
- `tests/sofia-external-postgres.integration.test.mjs`: testes reais em PostgreSQL 16 **efêmero** do GitHub Actions (`sofia_test`), incluindo dois workers concorrentes, interrupção, isolamento de empresas, token errado, status de quarentena, e backfill de cursor.
- CI `.github/workflows/next-delivery-quality.yml`: prepara banco efêmero para integração e executa typecheck do serviço.

## Invariantes de integridade
1. **O webhook só confirma a mensagem após a transação do inbox e cursor estar comprometida**. Duplicatas não alteram a janela de silêncio.
2. **A seleção por contato é serializada no PostgreSQL.** Uma tentativa em `processing` não é reivindicada por outro worker. Não existe TTL que libere automaticamente o mesmo pedido após timeout.
3. Mensagem nova que chega durante um lote já reivindicado fica pendente; não é anexada retroativamente a uma tentativa com possíveis efeitos externos.
4. O processador nunca infere sucesso por mensagem de IA. Exige um resultado `kind=committed` e uma referência de operação verificável. A verificação real desse comprovante ainda será implementada pelo motor de pedidos.
5. Falha de IA, UAZAPI ou banco após possível execução mantém a conversa bloqueada para revisão humana — **não repetir compra ou mensagem automaticamente**.
6. Lote acima do limite é movido para `uncertain/BATCH_TOO_LARGE` e exige intervenção antes de qualquer execução.
7. O receptor HTTP não importa nem inicia o worker. **Não existe motor real de checkout ligado à fila nesta etapa.** Não apontar webhook de cliente ao gateway novo.
8. Os dados do PostgreSQL externo são separados por `organization_id` e `instance_id`; a origem do tenant continua controlada pelo secret/config do serviço.
9. Nenhuma API de integração, workflow, SDK ou operação de banco Base44 foi adicionada.

## Não verificado / pendências
- Processador continuamente ativo/supervisionado, sem ocorrência de dual-run, e política de recuperação manual dos `processing` antigos.
- Portar o motor Sofia (catálogo ativo, complementos, meios de pagamento, entrega/retirada, troco, alteração/cancelamento, upsell e confirmação); criar pedido idempotente em fonte de dados definida.
- Outbox de envios UAZAPI com verificação de provider message ID e política segura de `429`/timeout.
- Conversa histórica e memória persistida no serviço próprio, sincronização autenticada com Next Delivery sem alterar Base44, observabilidade, alarmes, retenção LGPD, controles de acesso e backups.
- Testes ponta a ponta com UAZAPI, OpenAI e dados reais em staging; load/soak tests, failover e custo estimado por 1.000 contatos.
- `npm run typecheck` do aplicativo principal não é parte do quality gate; o tipo do serviço externo é validado à parte.

## Critérios GO / NO-GO
- GO apenas para revisão de código se `node --test tests/*.test.mjs`, PostgreSQL integração, `npm run lint`, `npm run build` e typecheck do serviço passarem.
- **NO-GO de deploy/cutover** enquanto não existirem motor de atendimento, checkout seguro, outbox e homologação real. Validação local/CI não é validação da UAZAPI ou de produção.
- Rollback atual: fechar/descartar a PR não integrada, sem alteração operacional.

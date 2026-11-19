# SDA — Next Delivery / Sofia: recuperação de mensagens assíncronas pendentes

Data: 19/11/2026. **Modo: implementação isolada em branch, sem publicação e sem alteração em produção.**

## Baseline
- PR #36 criou despacho por workflow para **somente** `automation_mode="test"` e `async_dispatch_enabled===true`; ambos devem estar habilitados explicitamente antes do teste, e a flag nova é `false` por padrão.
- Workflow principal chama `process_inbox_async` após 4 segundos. Se não iniciar, falhar, retornar `busy` ou perder o disparo, a mensagem pode ficar `pending`.
- Worker já bloqueia `failed/INBOX_RECONCILIATION_REQUIRED` e `processing` antigo; **não se permite replay automático de checkout ou envio de resultado incerto**.

## Entrega
1. `asyncInboxRecovery.mjs` mantém as decisões de retomada isoladas: apenas `pending` assinado, dentro de 10 minutos da assinatura, sem `processing` no contato, sem falha ambígua, limite de 5 tentativas persistidas e compare-and-set na versão da mensagem. Uma tentativa não modifica o carrinho/pedido; apenas autoriza a execução já protegida pelo worker.
2. O novo workflow `Sofia - Rechecagem inbox assincrona (somente teste).jsonc` observa `NexWhatsAppInbox:create`, aguarda 45 segundos e executa verificação; aguarda mais 2 minutos e revalida a mesma mensagem. Registro processado não é repetido; processamentos ativos e falhas ambíguas são bloqueados.
3. A rota `process_inbox_async` conserva toda a checagem de HMAC, empresa, status, conexão e número autorizado. Antes de disparar, registra a tentativa com CAS no registro `pending`.
4. A rota `inbox_async_health` exige `ownerAuthorized` e retorna até 100 metadados agregados e IDs de mensagens, sem conteúdo, número, contato, tokens ou HMAC.
5. A rota `inbox_async_manual_recovery` exige autenticação do proprietário/admin da organização, confirmação explícita e verificação do registro assinado; deriva a prova do backend, nunca da interface. Executa apenas em modo de teste e para pendências com idade mínima de 30 segundos.
6. A UI `SofiaAsyncRecoveryPanel` exibe a saúde da inbox e permite uma verificação controlada de mensagens elegíveis quando o modo é `test`; **não exibe o botão no atendimento live como ação ativa**.

## Comportamento permitido e proibido

- **Permitido**: repetir a *tentativa de execução* apenas quando o registro nunca entrou em `processing`, está `pending`, e não existe `processing` ou `failed` ambíguo para a conversa.
- **Proibido**: recriar pedidos, reenviar recibos por inferência, reabrir `failed`, expirar/soltar um lock de `processing`, contornar HMAC ou ativar para clientes live.
- **Sem resultado conhecido**: qualquer operação possivelmente executada antes de uma falha continua exigindo reconciliação manual pelas PRs #33–#35.
- **A falha do workflow**: as rechecagens são independentes do workflow primário, mas ambas dependem do serviço de workflows Base44. Se nenhum workflow disparar, somente o monitor/manual permitem identificar e tentar a recuperação; não há daemon autônomo externo.

## Regras de teste e gate de publicação
- Executar todos os testes, lint e build do repositório. Cobrir ordem das mensagens, concorrência CAS, tenant, habilitação test-only, limite, retries, atraso, HMAC vencido, falha ambígua, worker ativo, API autorizada e retorno ao monitor após retry.
- Testes com mocks e verificação de contrato de workflow **não confirmam** que Base44 executará 45 segundos ou 2 minutos com a latência contratada, nem que a UAZAPI reconhecerá um envio.
- **NO-GO para produção** sem staging com workflow, saldo/créditos, tenancy/RLS, número autorizado, métricas de consumo/latência, prova de idempotência checkout/UAZAPI e plano de retenção e expurgo LGPD.
- É necessário testar se duas instâncias de workflow começam em paralelo e se os limites de `entity_list` ficam abaixo do teto operacional.
- O `npm run typecheck` não integra o GitHub Actions atual; registrar como não executado caso não seja executado separadamente.

## Rollback / dependências
A PR #37 é cumulativa sobre #32, #33, #34, #35, #36, e todas estão em draft. **Não fazer merge ou publicar sem homologação e autorização de release.** Reversão atual: descartar PR/branch, sem alterar dados nem clientes reais. Se algum dia houver ativação de teste em staging, desligar a flag depois de conciliar tentativas pendentes; não interromper silenciosamente registros em `processing`.

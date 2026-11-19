# SDA — Sofia WhatsApp: revisão administrativa de incidentes

Data da implementação: 19/11/2026  
Modo: **desenvolvimento isolado**. Branch depende das PRs #32 e #33; nenhuma alteração foi publicada.

## Contexto e causa

O atendimento da Sofia no Next Delivery registrou erro de limite de consultas ao Base44, mensagens pendentes e falhas ambíguas. A PR #32 reduz polling; a PR #33 impede replay automático de falhas e adiciona diagnóstico agregado. O problema remanescente é que um incidente não tem um encerramento rastreável, impedindo a retomada mesmo após investigação humana.

## Entrega da PR #34

- Entidade `NexInboxIncidentAudit` recebe registro **anterior** à tentativa de alteração da fila, com operador autenticado, classificação do resultado, referência de evidência e horário.
- `NexWhatsAppInbox` armazena campos de resolução e o código `MANUALLY_CLOSED_NO_REPLAY`.
- Backend expõe `inbox_incidents` e `inbox_incident_close`, autorizados por `ownerAuthorized` e sempre filtrados por organização.
- Painel de ocorrências no WhatsApp exibe apenas metadados limitados e permite encerramento manual com confirmação reforçada.
- Nenhum método novo invoca criação de pedido, processamento de conversa, UAZAPI ou reenvio.

## Critérios de fechamento (restritivos)

1. O operador autenticado deve ser proprietário da organização (ou admin autorizado).
2. A mensagem **já deve estar em `failed` com `last_error=INBOX_RECONCILIATION_REQUIRED`**. Mensagens em `processing`, incluindo leases antigos, não podem ser resolvidas por este endpoint.
3. A automação deve estar em `off` de modo verificável e com atualização estável por pelo menos 60 segundos.
4. Não pode haver nenhuma outra mensagem `pending` ou `processing` do mesmo contato. A ausência é revalidada antes do compare-and-set.
5. O operador deve confirmar separadamente consulta à sessão, ao pedido/NativeOrder e ao registro real do provedor WhatsApp.
6. A evidência deve ter um identificador/protocolo verificável (não basta marcar as caixas).
7. O incidente não pode ter mudado de versão; atualização usa `updated_date` e `last_error` como condições.
8. Ação remove o corpo da mensagem do registro encerrado, preserva auditoria e nunca a processa de novo.
9. Dupla execução não produz dupla resolução.

## Limites e riscos conhecidos (NO-GO para produção)

- **Não é uma comprovação automática dos sistemas externos.** As caixas representam declarações do operador. A evidência deve ser validada por processo interno independente.
- **Auditoria é append-only na lógica deste endpoint, mas o esquema atual mantém permissão administrativa de edição/exclusão da entidade.** É necessário endurecer a imutabilidade/auditoria de banco antes de publicar.
- Incidentes que possuem mensagens `pending` posteriores ficam bloqueados até existir um processo de reconciliação dessas pendências; nunca liberar um lote antigo automaticamente.
- Incidentes `processing` presos precisam de verificação independente de que não existe worker ativo e de que eventual pedido/envio foi reconciliado.
- Falhas legadas anteriores à PR #33 não são fechadas automaticamente.
- É necessário definir retenção, acesso, expurgo e requisitos LGPD, pois a PR #33 preserva o corpo em casos ambíguos.
- Separação webhook/worker e idempotência ponta a ponta continuam pendentes. O gate da PR não prova funcionamento real da UAZAPI, Base44 ou OpenAI.
- O acesso de superadmin é transversal por decisão preexistente em `ownerAuthorized`; revisar política de auditoria antes de produção.

## Ordem de implantação e reversão

1. Revisar e integrar a PR #32.
2. Revisar e integrar a PR #33 (somente após #32).
3. Revisar a PR #34 e completar os itens NO-GO; somente então considerar integração.
4. Homologar em ambiente isolado (dados fictícios, falso provedor e falhas simuladas), depois ambiente de staging e somente por fim produção.
5. Não executar dados reais, disparar WhatsApp ou criar pedidos nesta entrega.
6. Se ocorrer regressão, manter PR #34 não integrada; o rollback atual é descartar a branch, sem alteração da produção.

## Testes

Quality gate da PR: `node --test tests/*.test.mjs`, `npm run lint`, `npm run build`. Cobertura inclui permissão, organização distinta, pausa e estabilização, concorrência, reexecução, auditoria e proteção contra reenvio. Testes de integração real e carga: **não executados**.

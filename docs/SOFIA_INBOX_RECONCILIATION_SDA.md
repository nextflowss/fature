# Next Delivery — SDA / Sofia: fila, falhas ambíguas e reconciliação

Data: 19/11/2026. Modo: **implementação isolada em branch**, sem publicação.

## Baseline e causa
- PR #32 (`fix/sofia-inbox-read-throttle-20261118`): diminuiu polling repetido por contato, com testes aprovados.
- Na operação real, a entidade `NexWhatsAppInbox` teve erro de limite `entity_list` e mensagens pendentes.
- A implementação anterior limpava o texto original ao marcar falha, inclusive após ações ambíguas (checkout e envio externo).
- Uma linha `processing` interrompida pode permanecer indefinidamente, sem saber se a IA, o pedido ou o envio foram executados.
- O webhook ainda faz o processamento na mesma requisição. **A separação em um worker confiável ainda não foi realizada.**

## Escopo desta branch
1. Falhas de processamento/entrega tornam-se `failed` com `last_error=INBOX_RECONCILIATION_REQUIRED` e uma classificação curta `failure_class`; não reexecutar.
2. Preservar temporariamente `body` em falhas ambíguas exclusivamente na entidade administrativa. Remover `contact_phone` e `customer_label` da linha, sem logar texto nem token.
3. Bloquear novas execuções do mesmo contato enquanto existir falha ambígua não resolvida.
4. Detectar uma linha `processing` antiga (>=15 min) e retornar `reconciliation_required`, sem apagar, marcar como finalizada nem reprocessar.
5. Uma falha de persistência do ACK após possível envio não será considerada sucesso; a linha permanece `processing` para reconciliação.
6. Endpoint de leitura `action=inbox_health`, com autorização do proprietário da organização ou admin. Retorna **apenas agregações** por status, idade e classe de erro. Limite de amostra: 200 linhas por organização; `sample_partial` sinaliza amostragem, não um total exato.
7. Uma ação administrativa `process_inbox` antiga já não destrói o conteúdo de mensagens expiradas: retorna status exigindo reconciliação.

## Garantias e não garantias
- **Garantia local de código**: não há replay automático de confirmações ambíguas nesta camada.
- **Não é garantia de entrega/exatamente uma vez**: UAZAPI, banco e criação de pedidos exigem um mecanismo transacional de idempotência, ACK e worker externos ponta a ponta.
- **Sem resolução automática**: bloqueios exigem auditoria humana antes de qualquer fechamento, reativação ou reprocessamento.
- **Não incluído**: UI de revisão/fechamento, rotina de retenção e expurgo, alarme automático, worker independente, carga real.
- **Privacidade**: mensagens com erro ficam acessíveis apenas à camada administrativa. É obrigatório definir prazo de retenção/expurgo e procedimento LGPD antes de habilitar em produção.
- **Produção**: não alterar dados operacionais nem enviar WhatsApp de teste nesta entrega.

## Procedimento obrigatório de reconciliação manual (planejado; não habilitado)
1. Localizar incidentes por organização e horário, verificando integridade da fila.
2. Comparar a mensagem do contato com a sessão `NexCommerceSession`, o pedido real `NativeOrder` e o recibo enviado pela UAZAPI.
3. Confirmar se houve criação de pedido, envio de mensagem, ambos ou nenhum, usando identificadores do provedor.
4. Nunca repetir `CONFIRMAR`, criar pedido ou disparar recibo sem verificar o resultado da operação anterior.
5. Registrar decisão do operador com responsável, evidências, horário e motivo.
6. Só então permitir nova tentativa ou encerramento do incidente, sem alterar preços ou inventar estado.

## Testes e porta de publicação
- Rodar `node --test tests/*.test.mjs`, `npm run lint`, `npm run build`.
- Testar: mensagem pendente, processamento antigo, falha antes/depois da entrega, duplo webhook, tentativa de replay e isolamento de tenant.
- Testes internos substituem apenas a API por mocks, **não certificam** a operação real.
- **NO-GO para produção** até concluir resolução operacional de incidentes, retenção de dados e homologação WhatsApp real com carga e rollback.
- Rollback: descartar a branch/PR; produção não foi modificada.

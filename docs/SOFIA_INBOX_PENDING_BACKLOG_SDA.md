# SDA — Sofia WhatsApp: reconciliação das mensagens pendentes

Data: 19/11/2026. Escopo: implementação em branch não publicada, dependente das PRs #32 → #33 → #34. Esta entrega é a PR #35.

## Problema comprovado
Quando `NexWhatsAppInbox` possui `failed` com `last_error=INBOX_RECONCILIATION_REQUIRED`, o worker bloqueia a conversa, por precaução. A PR #34 exige que não haja nenhuma linha `pending`/ `processing` para fechar o incidente. Isso protege contra replay, porém impede recuperar uma conversa que acumulou mensagens posteriores enquanto o atendimento estava travado.

## Implementação
- Endpoint autenticado `inbox_pending_list` recebe `organization_id` e `blocker_id` e lista somente metadados de `pending` para o contato correspondente. Não retorna texto, JID, telefone ou token.
- Endpoint `inbox_pending_close` permite ao proprietário/admin marcar a mensagem **mais antiga** como resolvida manualmente, sem executar agente, enviar WhatsApp ou criar pedidos.
- As ações possíveis são `handled_by_human` e `obsolete_after_review`. A ação `obsolete_after_review` exige exatamente as mesmas verificações que `handled_by_human`; não é descarte automático.
- O registro `NexInboxIncidentAudit` é gravado antes da limpeza da mensagem; o esquema proíbe update/delete por RLS. `verified_customer_contact` documenta que o operador verificou a necessidade de resposta humana.
- O registro da fila é movido de `pending` para `failed` com `last_error=MANUALLY_CLOSED_NO_REPLAY`, e seu corpo e identificadores do cliente são limpos após confirmação de persistência da auditoria.
- O painel da Sofia mostra pendências apenas ao selecionar uma falha principal, exigindo protocolo e checklist, com botão de encerramento condicionado ao estado do sistema.

## Invariantes de segurança
1. Incidente pai existe e continua `failed/INBOX_RECONCILIATION_REQUIRED`.
2. Mensagem pendente pertence à mesma organização e à mesma conversa.
3. Automação `off` há ao menos 60s, revalidada antes da escrita; não pode haver um `processing` (nem antigo) no contato.
4. Se a fila tiver mais de 100 mensagens pendentes, o endpoint fecha nenhum registro: uma revisão paginada/operacional é necessária.
5. Apenas o primeiro `pending` da ordenação por timestamp do provedor e chegada é elegível; nunca descartar mensagens posteriores antes das anteriores.
6. Confirmação explícita de sessão, pedidos, UAZAPI, atendimento humano e ausência de replay, mais evidência externa verificável.
7. A auditoria existe antes do compare-and-set `status/pending/updated_date/incoming_id`. Conflito não gera falsa confirmação de conclusão.
8. Nenhum caminho de API ou UI chama `process_inbox`, `runTurn`, `createNativeOrder` ou `/send/text` para reconciliar.
9. O incidente pai só poderá ser encerrado pela PR #34 **depois** de todas as pendências revisadas, e caso nenhum processamento continue ativo.

## Limitações/NO-GO
- Não há verificação automática de session/order/UAZAPI: a evidência é uma declaração do operador. Recomenda-se validar protocolos por serviço com IDs de ordem/cliente antes de habilitar em produção.
- Processamentos antigos `processing` permanecem bloqueados e não são encerrados nem replayados por esta entrega. Exigem checagem independente de atividade do worker.
- O formulário de reconciliação é um procedimento humano; não garante que um cliente tenha recebido uma resposta. A comunicação deve acontecer por atendimento humano verificado.
- Não resolve a causa-raiz do webhook que processa mensagens sincronamente. Worker independente, controle de concorrência ponta a ponta e recuperação transacional ainda pendentes.
- A PR #33 mantém conteúdo de `failed` até a revisão; é necessária política documentada de privacidade, prazo de retenção e expurgo LGPD.
- `rls.update=false/delete=false` deve ser verificado com Base44 staging. Um superadmin com acesso ao ambiente não equivale a armazenamento juridicamente imutável.
- Não publicar sem testes reais em staging com número autorizado, fluxo de operação de incidentes, teste de carga e revisão da segurança multi-tenant.

## Testes planejados/executados
Rodar GitHub Actions existente (`node --test tests/*.test.mjs`, `npm run lint`, `npm run build`). Casos de teste: autorização por tenant, ordenação, duplicidade, versão CAS, auditoria, falha de auditoria, alteração de automação, processing em progresso, checklist e sanitização.
A suíte local usa mocks de entidades; resposta real da UAZAPI, Base44, OpenAI e RLS: **não verificada**.

## Rollback e integração
Esta entrega permanece em branch sobre a PR #34. Pode ser descartada sem alterar a produção. Não integrar fora da ordem #32 → #33 → #34 → #35. Não migrar/suprimir dados existentes automaticamente nem modificar instâncias WhatsApp.

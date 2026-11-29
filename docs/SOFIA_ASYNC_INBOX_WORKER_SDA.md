# SDA — Next Delivery / Sofia: processador desacoplado do webhook (teste)

Data: 19/11/2026. Modo: **código experimental isolado em branch**, sem publicação, migração de dados, alteração de instância UAZAPI ou ativação do worker.

## Baseline e causa
O webhook `handleWebhook` da função `nexWhatsAppCommerce` usa `enqueueWhatsApp` e logo chama `processWhatsAppInbox` na mesma requisição. A função espera 3,2 segundos de silêncio, consulta o banco, chama a IA e envia o WhatsApp. Eventos simultâneos podem ocupar múltiplas requisições e amplificar o limite de `entity_list`. As PRs #32–#35 reduzem polling e adicionam reconciliação manual, mas não separam o processamento do recebimento.

## Arquitetura experimental
1. **Somente quando** `NexWhatsAppConnection.async_dispatch_enabled===true` **E** `automation_mode==="test"` **E** `debounce_enabled!==false`, o webhook de mensagens UAZAPI persiste a mensagem em `NexWhatsAppInbox` com `dispatch_mode="workflow_test"` e prova HMAC temporária. Ele retorna imediatamente após confirmar persistência, sem chamar IA nem enviar mensagem.
2. O workflow `Sofia - Processar inbox WhatsApp (teste assincrono).jsonc` observa apenas evento `create` com `dispatch_mode=workflow_test`, espera `PT4S` e invoca a função `nexWhatsAppCommerce` com ação `process_inbox_async`, a organização do evento, o ID da entidade e a prova.
3. O endpoint **não confia** nos parâmetros do evento. Recarrega a entidade, compara `organization_id`, exige `status=pending`, JID válido, conexão ativa e conectada, modo teste, flag habilitada, número permitido, mesmo identificador da conexão e assinatura HMAC válida (validade 10 min, tolerância de futuro 30 s).
4. Depois das verificações, reaproveita `processWhatsAppInbox` e `drainWhatsAppInbox`, mantendo regras de checkout, idempotência, espera inteligente e bloqueios por incidente pré-existentes.
5. Se a flag está ausente, falsa ou o modo é `live`, o webhook mantém seu processamento **síncrono anterior**. Nenhum caminho live é migrado nesta entrega.

## Segurança e credenciais
- A assinatura usa o segredo de criptografia **somente no servidor**, HMAC-SHA256 em escopo da empresa, contato, mensagem, conexão, horário de emissão e nonce aleatório; a prova expira em até dez minutos.
- A prova de curta duração **não é o token da UAZAPI** e não deve aparecer em respostas, logs, screenshots ou diagnósticos. A entidade `NexWhatsAppInbox` é administrativa e o acesso deve ser validado em staging.
- Nenhum operador pode ativar o novo modo pelo painel nesta entrega. O campo `async_dispatch_enabled` tem padrão `false`, não há rota de ativação e só pode ser alterado por um procedimento controlado de homologação em ambiente isolado.
- Se a automação for pausada ou a conexão alterada entre o recebimento e o workflow, o worker rejeita a execução. O registro permanece pendente para investigação, sem replay automático.

## Critérios de aceite local
- Regressão completa (`node --test tests/*.test.mjs`), lint e build passam.
- Testes verificam HMAC inválido, expirado, organização/contato/ID diferentes, conexão alterada, nonce diferente, comportamento síncrono padrão, persistência e duplicidade na inbox e contrato do workflow.
- Nenhum dado, pedido ou WhatsApp real deve ser modificado por esta implementação.

## Limitações críticas e NO-GO para produção
- **Agendamento da workflow não homologado no Base44 real**. O fluxo pode consumir créditos de integração, falhar ao iniciar ou executar com atraso. Um teste de código não garante que `PT4S` ou `invoke_backend_function` serão executados no ambiente do usuário.
- **Ainda não há recuperação automática confiável do caso `busy`**. Dois workflows simultâneos podem competir: o evento posterior pode terminar `busy`, deixando `pending`. Não ativar em live sem retry idempotente durável, controle do estado de execução e monitoramento real.
- **Sem exatamente-uma-vez ponta a ponta**. A UAZAPI pode confirmar um envio ou o checkout pode persistir antes de uma falha; os fluxos da PR #33 continuam bloqueando replay ambíguo.
- **Ativação/deploy não realizados.** Validação real de Base44 entity triggers, auth, RLS, custos, créditos, concorrência, demora, geração OpenAI, envio UAZAPI, retentativas e carga não executada.
- É necessária operação de monitoramento e política LGPD para retenção dos eventos e provas.
- Não alterar manualmente `async_dispatch_enabled` em dados de produção sem homologação e plano de reversão. Mesmo modo teste não deve ser habilitado sem confirmar workflow ativo e suporte a créditos.

## Protocolo de staging proposto
1. Instalar schema/função/workflow em ambiente isolado, confirmar `async_dispatch_enabled=false` em todas as conexões.
2. Habilitar **apenas uma organização fictícia e um número de teste**, depois confirmar que o webhook retorna ao enfileirar e o workflow dispara após o silêncio.
3. Simular pares de mensagens rápidas, duplicidades, mudanças de modo, suspensão de webhook, falta de crédito, `busy`, falha de IA, falha de envio e criação ambígua de pedido.
4. Capturar latência por etapa, contagem de consultas `entity_list`, pendências >30 segundos, saldo/créditos de workflow e taxa de conclusão.
5. Desativar a flag diante de falha, abrir incidentes sem replay, investigar, e não habilitar em outras lojas.
6. Só considerar habilitação live após implementar retry durável, recuperação de worker, monitoramento automático e testes reais aprovados.

## Dependências e rollback
Esta branch contém mudanças **acumuladas** das PRs #32, #33, #34 e #35; não integrá-la isoladamente na main antes delas. Rollback atual: descartar PR/branch; nenhum dado/serviço de produção foi alterado. Em futura ativação, reversão por `async_dispatch_enabled=false` somente após conciliar pendências já disparadas, sem silenciar provas de falha.

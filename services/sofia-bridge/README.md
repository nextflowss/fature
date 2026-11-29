# Sofia Bridge — integração UAZAPI independente do Base44

**Status: implementação inicial NÃO publicada, sem atendimento automático nem criação de pedidos.**

Este serviço é uma aplicação autônoma em **TypeScript + Node.js 22**, com **PostgreSQL externo**. Recebe webhooks da UAZAPI diretamente e possui um adaptador de envio HTTP direto. Não usa SDK, funções, workflows ou créditos de integração do Base44 para esse caminho.

## O que já funciona no código

- Receptor HTTP `POST /webhooks/uazapi/:instanceId`, sem passar pelo Base44.
- Validação do token da instância recebido no envelope UAZAPI, comparação em tempo constante e conferência opcional do `instanceName`.
- Escopo da organização determinado por configuração do próprio servidor, **nunca pelo JSON do remetente**.
- Aceita somente texto de contatos individuais; ignora mensagens próprias/grupos e declara expressamente mídias não suportadas nesta etapa.
- Grava antes de responder `202`, deduplica por `(instance_id, incoming_id)` via UNIQUE no PostgreSQL. Responde `503` quando não consegue persistir.
- `sendUazapiText` usa `fetch` HTTPS com header `token` e `POST /send/text`. Network timeout/5xx é classificado como `uncertain` e **não reenvia automaticamente**.

## Como executar em staging (não produção)

1. Instale Node.js **22.18+**, PostgreSQL 14+ e configure um servidor HTTPS/reverse proxy com acesso externo.
2. Em `services/sofia-bridge/`, execute `npm install`.
3. Crie um banco dedicado externo e aplique, nesta ordem, `sql/001_inbox.sql` e `sql/002_durable_worker.sql` usando um administrador PostgreSQL separado. Não use banco da operação real nesta etapa.
4. Configure secrets do servidor (nunca em Vite, frontend, commit ou logs):
   - `DATABASE_URL`: conexão PostgreSQL exclusiva do bridge.
   - `SOFIA_INSTANCES_JSON`: JSON com instâncias de **teste** cadastradas no servidor, por exemplo:
     `[{"id":"loja-teste","organizationId":"org-teste","instanceName":"Instancia Teste","baseUrl":"https://sua-uazapi.exemplo","token":"TOKEN-REAL-APENAS-NO-SECRET-MANAGER","enabled":true}]`.
   - `PORT`: porta do servidor, padrão `8080`.
5. Suba com `npm start` atrás de HTTPS. `GET /healthz` valida processo HTTP, **não valida conexão UAZAPI nem PostgreSQL**.
6. Configure um webhook UAZAPI **somente em instância de teste isolada**, com `url: https://seu-dominio/webhooks/uazapi/loja-teste`, `events:["messages"]`, `excludeMessages:["wasSentByApi","fromMeYes","isGroupYes"]`. Nunca toque em `/globalwebhook`.
7. Envie texto fictício e confira a linha `pending` no banco; reenvie o mesmo ID e confirme apenas uma linha persistida.
8. Não ligue ao WhatsApp de cliente ou ao motor de pedidos antes dos passos pendentes abaixo.

## Pendências antes de ficar operacional

**O núcleo transacional do worker está implementado, mas NÃO existe um processo de produção que o execute, nem um adaptador de IA/pedidos.** Não envie clientes para esse webhook agora: ele registra as mensagens, mas não responde automaticamente. É uma fundação para desacoplar o fluxo.

Para substituir completamente o circuito atual, implementar em fases:

1. **Integrar o worker ao motor de pedidos**: o núcleo já tem `PostgresDurableInboxQueue` e `processNextBatch` com cursor transacional por contato, espera mínima de 3,2s, limite de 15 mensagens por lote, `FOR UPDATE SKIP LOCKED` e registro de processamento incerto. Falta o motor de negócio, a execução contínua e os alertas de `processing` antigo; não repetir checkout/envio incerto.
2. **Portar/adaptar o motor Sofia** para serviço próprio: agentes OpenAI com chave própria, memória, regras de menu/compostos, oferta, cobrança, troco, confirmação e idempotência.
3. **Contrato de dados independente**: PostgreSQL próprio para sessões, carrinho, catálogo e pedidos OU API autenticada e transacional de sincronização com Next Delivery (verificar quais operações ainda dependem do Base44). Não afirmar independência total da licença enquanto a fonte de verdade permanecer no Base44.
4. **Outbox e verificação** do envio UAZAPI, confirmação de provider ID, controle de 429, reconciliação de falhas incertas, métricas, retenção LGPD.
5. **Homologação** com testes de carga, duplicidade, desconexão/reconexão, segurança de tenancy, testes de checkout e rollback. Só então alterar uma URL de webhook existente, por ID, para a instância de teste e planejar transição de produção.

## Separação de custos e licenças

- Chamadas HTTP UAZAPI, recebimento de webhook, PostgreSQL e execução Node neste serviço: **não utilizam créditos de integração Base44**.
- Hospedagem, backup, tráfego, banco, OpenAI e UAZAPI podem cobrar seus próprios valores e estão sujeitos a termos/licenças próprios.
- Se o Next Delivery continuar hospedado no Base44 e o bridge depender de seus dados, essa parte do produto continua sujeita às políticas e disponibilidade Base44.
- TypeScript/Node.js e PostgreSQL permitem operação em infraestrutura sua ou provedores diferentes, mas não tornam hospedagem gratuita.

## Segurança

- Tokens de instância no backend; aceitar o token do webhook como credencial e rejeitar divergências sem expor detalhes.
- Nunca registrar o JSON bruto do webhook, telefone completo, token ou conteúdo dos clientes em logs.
- Não confiar em `BaseUrl` vindo no webhook; o host UAZAPI de saída deve vir do secret/config do servidor.
- HTTPS, firewall, rate limiting por origem/instância, MFA em contas de operadores, segregação de tenants, backups e rotação de credenciais são requisitos antes de produção.
- Token no JSON de ambiente é somente um mecanismo inicial de staging; para escala multi-tenant, migrar para secret manager e rotação.
- Mensagens sem texto (áudio/foto/PDF), cancelamento e alterações de pedido NÃO são suportadas pelo bridge nesta etapa.

Rollback atual: descartar esta branch/PR, sem alteração na produção. Leia também `docs/SOFIA_BRIDGE_INDEPENDENCE_SDA.md` na raiz do repositório.

## Núcleo da fila externa (etapa 2 — ainda não ativado)

Arquivos: `src/processor.ts`, `src/postgres.ts` e `sql/002_durable_worker.sql`.

- `PostgresInbox.insert` grava a mensagem e atualiza o cursor da conversa **na mesma transação PostgreSQL**. Se uma das etapas falhar, a requisição recebe erro e nada é confirmado como recebido.
- `PostgresDurableInboxQueue.claimReady` seleciona apenas conversas sem `processing`, `uncertain` ou `failed` anterior; espera **3,2 segundos** desde a última mensagem e usa `FOR UPDATE SKIP LOCKED` para evitar que dois processadores reivindiquem a mesma conversa.
- Cada lote contém até **15 mensagens**, na ordem do timestamp do provedor, data de chegada e ID. Lotes maiores entram em `uncertain/BATCH_TOO_LARGE` e precisam de revisão humana; não geram resposta/pedido pela metade.
- `processNextBatch` recebe um `ExternalOrderEngine` injetado. Ele somente encerra como `processed` quando um adaptador externo devolve `kind:"committed"` com comprovante verificável. Erro, timeout ou falta de comprovante viram `uncertain`, nunca retry automático.
- `finalize` exige o `claimToken` exato e todos os IDs, com rollback em conflito. Lotes em `processing` que sobrevivem a uma queda **não são liberados automaticamente**: a investigação humana é obrigatória.
- O `server.ts` **não** importa nem inicia o worker. Nenhum código novo liga IA, pedidos ou UAZAPI automaticamente. **Não habilitar consumo de mensagens até existir um adaptador transacional de negócio testado.**

### Testes

A PR usa os testes unitários `tests/sofia-external-worker.test.mjs` e os testes PostgreSQL em `tests/sofia-external-postgres.integration.test.mjs`. O último exige uma base **exclusiva de testes** chamada `sofia_test`, acessada via `SOFIA_TEST_DATABASE_URL`; na ausência da variável, o teste é ignorado. O GitHub Actions provê PostgreSQL 16 efêmero para integração sem Base44.

**Nenhuma dessas rotinas aplica migração à produção, ativa webhook, altera dados Base44 ou envia WhatsApp real.**

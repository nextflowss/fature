# SDA — Sofia / UAZAPI independente de licença e créditos Base44

Data: 19/11/2026. Pedido: linguagem e infraestrutura para executar UAZAPI **sem usar créditos de integração Base44 nem depender da sua hospedagem/licença para receber ou enviar mensagens**.

## Diagnóstico comprovado

No repositório, `base44/functions/nexWhatsAppCommerce/entry.ts` recebe o webhook UAZAPI via domínio `next-delivery.base44.app` e chama lógica da Sofia e envio `/send/text` a partir de uma função Base44. PRs #36/#37 introduziram workflows de teste Base44. A dependência dos workflows é incompatível com a restrição solicitada.

**Nota técnica**: não é a linguagem TypeScript, JavaScript ou Python que remove créditos. São o local da execução, o tipo de API usada e o armazenamento. Chamadas UAZAPI REST diretas são possíveis em qualquer linguagem HTTP; aqui selecionamos TypeScript + Node.js e PostgreSQL externos por adequação à base existente.

Fontes oficiais:
- UAZAPI: https://docs.uazapi.com/docs/integrations-webhooks
- UAZAPI: https://docs.uazapi.com/endpoint/post/send~text
- UAZAPI: https://docs.uazapi.com/docs/authentication

## Novo limite de responsabilidade

UAZAPI → HTTPS no gateway Node externo → validação de instância no próprio servidor → persistência durável PostgreSQL → (futuro worker externo) → OpenAI própria/UAZAPI HTTP → (futura sincronização segura) Next Delivery.

**Nenhuma chamada ao SDK Base44 existe no gateway.** Não cria/deleta pedido, não chama IA, não envia automaticamente mensagens recebidas e não altera as conexões UAZAPI existentes.

## Critérios de aceite nesta entrega

1. Entrada com token inválido ou instância errada: rejeitar `401`.
2. Mensagem duplicada: responder com sucesso, sem criar segundo registro.
3. Banco indisponível: responder `503`; nunca confirmar mensagem não gravada.
4. Mensagem de outra organização: não aceitar tenant do payload; usar mapeamento da instância do servidor.
5. Envio UAZAPI: HTTPS, header `token`, `POST /send/text`, `linkPreview:false`, sem intermediários Base44.
6. Timeout/5xx de envio: resultado incerto, sem repetição cega.
7. Registro só de texto; mídia explicitamente fora do escopo desta fase.
8. Sem mudanças em `main`, configurações de UAZAPI, produção ou pedidos.

## Diferenças em relação às PRs anteriores

- #32–#35: proteção e reconciliação na inbox que ainda usa Base44.
- #36–#37: workflows e watchdog **dentro do Base44**, incompatíveis com independência de licença. Preservados no GitHub apenas para histórico, mas não são o caminho definitivo para Sofia.
- Esta PR: serviço externo isolado, desenhado para posterior substituição desse pipeline. Não mesclar workflows de #36/#37 como estratégia final de independência.

## NO-GO e próximos incrementos

- **NO-GO para mudar UAZAPI de produção:** ainda não há worker/motor de pedidos externo nem integração transacional de catálogo/pedidos.
- **NO-GO para afirmar custos Base44 zero no produto todo:** frontend e banco do Next Delivery continuam dependentes do Base44.
- Falta instalar e validar TypeScript/PostgreSQL no ambiente real; testar com UAZAPI, OpenAI, carga, LGPD, backup, RLS e failover.
- Necessário construir worker de estados e transação, portar regras do motor atual com suíte de regressão, sincronizar com Next Delivery mediante API autenticada, executar homologação e migração de webhook por ID.
- Serviço externo depende de hospedagem e custos externos; não é garantia de operação gratuita.

## Rollback e preservação

Esta branch contém código novo em `services/sofia-bridge/`, testes isolados e documentação. Não muda handlers, schema ou workflows existentes nem segredos. Por isso não altera atendimento real; rollback é descartar a branch. Protocolo de implantação futura deve ter janela e plano de fallback, sem dois endpoints processando o mesmo evento simultaneamente.

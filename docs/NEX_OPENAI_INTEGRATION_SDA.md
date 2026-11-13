# SDA — Integração OpenAI para Nex IA / Next Delivery

Data: 2026-11-12 (sessão próxima da meia-noite, fuso America/Fortaleza)
App: `6a98364ab4ca69fd47ed8b20`
Checkpoint anterior: `6af67996b5a97accfc62448f`, commit `f90f8af2ae41d69b16a52ebc38e94dbcab267ecb`.
Modo: implementação com credencial externa ainda não cadastrada. Publicação manual não solicitada.

## Diagnóstico
- Usuário recebeu o aviso `A IA não respondeu agora. Tente novamente. Nenhuma mensagem foi enviada pelo WhatsApp.` em Nex IA → Testar atendimento.
- A função `base44/functions/previewNex/entry.ts` antes chamava `base44.integrations.Core.InvokeLLM({prompt})` e retornava mensagem genérica HTTP 503 quando a chamada falhava. Falha da dependência foi confirmada no código, mas o motivo exato do provedor anterior não foi confirmado (não havia logs disponíveis na consulta da plataforma).
- Consulta ao catálogo de **nomes de segredos da Base44** revelou três segredos UAZAPI/WhatsApp, nenhum com nome `NEXTDELIVERY_OPENAI_API_KEY`. Os valores dos segredos não foram lidos ou retornados.
- Perfil Nex estava configurado com nome no print do usuário, mas não foi alterado pela integração.
- Necessidade: usar API OpenAI diretamente do backend, com chave protegida, contexto real e mensagens coerentes de falha.

## Implementações
1. `base44/functions/previewNex/openaiClient.mjs`: integração com **OpenAI Responses API** via `POST https://api.openai.com/v1/responses`; chave de `Deno.env.get("NEXTDELIVERY_OPENAI_API_KEY")`; modelo padrão `gpt-4.1-mini` e substituição opcional por `NEXTDELIVERY_OPENAI_MODEL`; teto de tokens de saída 320/480 (até 700 utilitário); `store:false`; timeout 18s; extrai apenas segmentos `output_text` de mensagens; trata formatos inválidos, autenticação, saldo, rate limit, modelo, resposta incompleta ou vazia; não escreve token nem payload sensível nos logs.
2. `base44/functions/previewNex/openaiPrompt.mjs`: separa as instruções da mensagem do usuário; respeita a personalidade salva e orientações da empresa; consulta produtos ativos, complementos e ordenação, taxa configurada (nunca transforma `null` em grátis), zonas, formas de pagamento e pedido mínimo. Sem confirmar pedidos ou prometer cobrança no chat de teste. Filtros por organização no backend, com exclusão de grupos de produtos inativos.
3. `base44/functions/previewNex/entry.ts`: substitui `InvokeLLM` por `requestOpenAI`. Novo `provider_status` (verificação da presença e formato da chave, sem testar a rede) e `provider_test` (chamada real minimalista verificando resposta 'OK'), ambos exclusivos do proprietário/admin validado. Falta da chave retorna erro instrutivo antes de criar uma sessão. Histórico da conversa fica em `NexConversation` / `NexConversationMessage` e é fornecido à OpenAI como contexto. A resposta só é persistida em caso de sucesso. Nenhum pedido é criado, nenhuma mensagem WhatsApp é enviada.
4. `src/components/delivery/nex/NexOpenAIStatus.jsx`: UI compacta e mobile-first, mostra chave ausente/configurada, modelo, permite verificar e testar conexão, ajuda a cadastrar a chave nas configurações seguras da Base44 e aponta para `https://platform.openai.com/api-keys`. Nenhum campo para digitar chave em frontend e nenhum segredo retornado.
5. `src/components/delivery/nex/NexPanel.jsx`: indicador dentro de 'Testar atendimento'; preserva rascunho digitado se uma chamada falhar, em vez de perder a mensagem.
6. `src/components/delivery/IntegrationsWorkspace.jsx`: aba **OpenAI** ao lado de InstaDelivery e WhatsApp, com a mesma UI de status.
7. `base44/functions/nexWhatsAppCommerce/openaiClient.mjs` e `openaiPrompt.mjs`: cópias por função (a Base44 não permite imports relativos fora da pasta da função). `nexWhatsAppCommerce/entry.ts` só usa OpenAI para perguntas livres não entendidas na fase de menu/carrinho, se a chave existir. O motor determinístico permanece autoritativo para produto, complemento, preço, taxa, pagamento, troco e checkout; se a OpenAI falhar, retorna a resposta guiada existente. Uma resposta da OpenAI que contenha valores `R$` não substitui o texto guiado, para evitar cotações numéricas não verificadas. Não altera instância ou webhook da UAZAPI e não altera fluxos de pedidos de outras empresas.
8. `nexWhatsAppCommerce/commerceModel.mjs`: função pura `shouldUseOpenAI` seleciona apenas perguntas abertas que a navegação guiada não respondeu.

## Validações
- Antes: `node --test tests/*.test.mjs` = **208 PASS, 0 FAIL**, lint/build PASS, typecheck com 122 erros antigos.
- Depois: **218 PASS, 0 FAIL** em `node --test tests/*.test.mjs`.
- `npm run lint` = PASS.
- `npm run build` = PASS.
- `npm run typecheck` = continua em 122 erros preexistentes, nenhum novo verificado nas mudanças.
- Bundle via `esbuild` em `previewNex/entry.ts` e `nexWhatsAppCommerce/entry.ts` = PASS.
- Testes de `requestOpenAI` com fetch simulado validaram schema Responses API, autorização somente por header backend, `store:false`, parser de output, cenários 401/403/429/quota/404/500, rede indisponível e falta de chave. Simulações do menu/complementos/checkout preservadas.
- **Não foi executada uma chamada real autenticada à API OpenAI**, porque nenhuma chave foi configurada no Next Delivery. Não afirmar 'API conectada' antes de `provider_test`.
- **Não foi realizado teste visual autenticado em um navegador real**, nem teste de entrega end-to-end via WhatsApp.
- Nenhum registro de pedidos/financeiro, senha, token UAZAPI ou instância real foi alterado por esta implementação.

## Próximo passo obrigatório do administrador do app
1. Criar uma chave de projeto em `https://platform.openai.com/api-keys`. A assinatura ChatGPT não cobre chamadas à API de modo geral; configurações e créditos da API são independentes. Configurar orçamento e limites no projeto.
2. Abrir Base44 → app Next Delivery → Segredos do aplicativo. Adicionar segredo com nome EXATO: `NEXTDELIVERY_OPENAI_API_KEY`. Valor: chave criada. **Não colar no chat, no código, ou em campo público.**
3. Reabrir Next Delivery → Integrações → OpenAI → Atualizar → Testar conexão. Confirmar resposta efetiva do provedor.
4. Nex IA → Testar atendimento → dizer `Oi`, pedir um produto e perguntar por preço/entrega. Confirmar que falta de taxa ou pagamento cadastrado é informada, não inventada.
5. O WhatsApp em modo teste continua exigindo ativação independente UAZAPI e telefone autorizado. Sem publicação e homologação não habilitar clientes gerais.

## Riscos, GO/NO-GO e rollback
- GO para código de integração e prévia com chave configurada e teste proprietário.
- NO-GO para declarar uso real da OpenAI validado ou liberar produção WhatsApp antes de testar credenciais, faturamento, end-to-end, concorrência, latência do webhook e isolamento entre empresas.
- Usar `store:false` desabilita armazenamento de respostas pela Responses API, mas os dados enviados ainda são processados pela API; limitar o histórico e o contexto é importante.
- Chave é por **aplicativo Base44** (uso compartilhado entre tenants, faturado no mesmo projeto OpenAI). Dados de contexto são isolados por `organization_id`.
- O fluxo guiado WhatsApp existente continua operativo mesmo sem chave; a chamada à OpenAI é opcional apenas para perguntas abertas. Não concede ferramentas de faturamento ou alteração de cadastro ao modelo.
- Desfazer cirurgicamente os módulos alterados, ou retornar ao checkpoint de antes `6af67996b5a97accfc62448f` se houver regressão grave. Não apagar segredos nem dados reais.

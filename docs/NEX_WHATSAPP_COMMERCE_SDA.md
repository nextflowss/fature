# Next Delivery — SDA: atendimento WhatsApp independente por UAZAPI e simulador de vendas

Data: 2026-11-12 / estado da integração verificado em 2026-11-13 (fuso do sandbox)
Modo: implementação com ativação gradual, **automação desligada na instância real até autorização do proprietário**.
App `6a98364ab4ca69fd47ed8b20`.
Checkpoint anterior: `6af6677dc34f315588b8714a`; commit `20c1ebf9dc5301a2bd628696f1460387bca03be5`.

## Causa identificada
- Pareamento UAZAPI correto, mas o código anterior não registrava callback de mensagens nem enviava respostas. `manageNexWhatsApp.state.agentRepliesEnabled` permanecia sempre `false`.
- Uma instância `connected` existe, ligada exclusivamente ao tenant `nextflows`, usando credencial de instância criptografada. Nenhum webhook foi alterado durante esta implementação.
- A consulta de dados encontrou **zero** linhas de `NexProfile` salvas; owner precisa configurar personalidade em Nex IA.
- Loja Dgustar VG tem `payment_methods: []`, `delivery_fee_default: null`, `delivery_fee_mode: fixed` e nenhuma zona cadastrada. Não inventar taxa, não afirmar pix/cartão aceito sem cadastro e não habilitar pedidos reais até ajuste das configurações.
- A versão de entrada pública `https://nextdeliverycontrol.base44.app/functions/nexWhatsAppCommerce` respondeu ao GET com HTTP 405 (rota instalada). POST sintético **sem segredo** recebeu HTTP 401 (bloqueado como esperado). Não enviamos WhatsApp real, não alteramos uma instância e não criamos pedidos reais durante os testes.

## Mudanças
1. `base44/functions/manageNexWhatsApp/entry.ts`: ações para `webhook_state` (somente leitura), `enable_test` (ativação restrita a um telefone autorizado pelo proprietário), `disable_auto` (pausa respostas, sem desconectar o número), `enable_live` (solicita confirmação explícita e só habilita após webhook, NexProfile, conclusão do teste de pedido, meios de pagamento e taxa cadastrados). Contratos de criação, pareamento e desconexão preservados.
2. `base44/functions/manageNexWhatsApp/webhookModel.mjs`: assinatura HMAC-SHA256 da URL callback por empresa e instância, URL absoluta conhecida `nextdeliverycontrol.base44.app/functions/nexWhatsAppCommerce`, nunca divulga token/secret ao cliente. Usa exclusivamente GET/POST **/webhook da instância** com `action:add/update` e confirma pelo GET, preservando os webhooks de outros serviços. Exclui mensagens `fromMeYes`, `wasSentByApi` e `isGroupYes`; não mexe no `/globalwebhook` do Next OS.
3. `base44/functions/nexWhatsAppCommerce/entry.ts`: endpoint HTTP público para webhooks autenticados com `?org` e chave HMAC mais token real da instância; compara identidade e verificações, impede processamento em modo `off`, ignora grupos, mensagens próprias, mensagens não textuais, sem timestamp ou antigas, e ignora contatos diferentes do telefone autorizado no modo de teste. Duplicatas com envio confirmado não respondem outra vez; duplicata após falha de envio pode reusar resposta armazenada. Não expõe segredos em logs. `/send/text` apenas para chat individual originador.
4. `base44/functions/nexWhatsAppCommerce/commerceModel.mjs` com dependências locais copiadas do motor de preços nativo: assistente guiado por estado e carrinho, FAQ consultando preço real, taxa, formas de pagamento sem alucinar, complementos organizados por `sort_order`, seleção obrigatória e limites, produto indisponível/estoque, opcional upsell de destaque ou bebida/sobremesa, modalidade delivery/retirada, bairro/taxa, endereço, nome, forma de pagamento, dinheiro e troco. Soma validada pela autoridade de preço no backend. No **teste** não cria vendas; em **produção** só prepara `createNativeOrder` após `CONFIRMAR`, com idempotência, preço e disponibilidade revalidados pelo checkout canônico.
5. `NexCommerceSession` entity com RLS admin-only e isolamento por empresa/contato/sessão. `NexWhatsAppConnection` agora armazena estado de automação, telefone de teste, último recebimento e retorno com sucesso, carimbo de pedido simulado completo e erro sanitizado.
6. `src/components/delivery/nex/NexCommercePreview.jsx`: simulador conversacional dentro do painel, usando as mesmas regras do webhook e preços reais, sem lançar `NativeOrder`.
7. `src/components/delivery/nex/WhatsAppAutomationPanel.jsx` + `NexWhatsAppPanel.jsx`: botões de teste e pausa, campos de telefone, resumo de requisitos, liberação de produção somente quando todos os requisitos autorizados estiverem confirmados. UI só aparece em conexão pareada.
8. Rotas `/webhook` e `/send/text` adicionadas ao redirecionador same-origin seguro, sem permitir envio de credenciais a hosts externos.
9. Atualizado teste estático anterior para novo modo. Inclusão de bateria de testes de compra, valores, troco, complementar/upsell, cliente, tenant, autenticação UAZAPI, proteção contra loops e ausência de pedido real em testes.

## Testes e validações
- Base: `node --test tests/*.test.mjs` => 195 pass; lint e build pass; typecheck 122 erros antigos.
- Depois: `node --test tests/*.test.mjs` => **208 pass, 0 fail**.
- `npm run lint` => PASS.
- `npm run build` => PASS.
- `npm run typecheck` => 122 erros preexistentes, zero novos identificados em arquivos alterados.
- Backend esbuild de `nexWhatsAppCommerce/entry.ts` => PASS.
- Backend esbuild de `manageNexWhatsApp/entry.ts` => PASS.
- GET real sem credencial ao endpoint público => 405; POST com JSON falso sem chave => 401. **Nunca chamar endpoint com token real em relatório.**
- NÃO EXECUTADO: mensagem real WhatsApp→UAZAPI→callback→gerar resposta→entregar no celular; necessita ação do proprietário para ativar teste e número autorizado. Não houve pedido real salvo, nem mensagem real enviada por IA.

## Restrições intencionais
- O motor WhatsApp é atualmente **conversa de venda guiada determinística**, apoiada nos produtos e preços persistidos; não executa LLM livre para cada texto nem transcreve áudio. A prévia antiga do Nex com LLM continua separada. Não alegar que é um chatbot livre IA plenamente testado. Histórico de carrinho por contato é persistido; regras de `NexProfile.rules` permanecem administradas no Nex e ainda não são interpretadas pelo motor de compras, para não substituir preços e políticas.
- Em modo teste, métodos PIX/Dinheiro/Cartão podem aparecer como exemplos mesmo sem método cadastrado, com indicação `Somente na simulação`. Não informa valores de entrega inexistentes; confirmação avisa que total exige ajuste de configuração.
- O receptor atual processa e envia resposta na mesma requisição HTTP; a recomendação oficial UAZAPI para produção é ACK 200 imediato + inbox persistente e worker assíncrono. **NÃO homologado para alto volume ou produção sem teste de webhook e reprocessamento robusto**. Worker UAZAPI não garante nova tentativa após erro HTTP.
- Envio real pode falhar após persistência do estado; para evitar ordem duplicada, pedido real usa `client_request_id` do checkout canônico. Mensagens repetidas já enviadas não disparam resposta extra, quando o registro de envio persistiu.
- Não existe garantia de entrega para mensagens de áudio/mídia, nem handoff humano automático. Não prometer tais recursos.
- Não mexer no webhook global do Next OS e nas instâncias existentes que não pertencem ao Next Delivery.

## GO / NO-GO
- GO para **simulador autenticado e modo de teste restrito**, depois de o proprietário configurar um perfil Nex e registrar um contato de teste na interface.
- NO-GO para **liberar produção a todos os clientes** antes de validar ponta a ponta em WhatsApp real, resposta duplicada, dados de pagamento/taxas e infra de fila ACK rápido em volume.
- Não houve publicação manual do frontend no site público. Código e backend foram escritos no sandbox Base44, com sincronização automática; prévia no editor.
- Rollback cirúrgico ou restaurar checkpoint anterior `6af6677dc34f315588b8714a`.

## Passo a passo do proprietário
1. Nex IA → configurar e salvar nome, saudação e estilo.
2. Integrações → WhatsApp (UAZAPI) → Atendimento automático → informar seu **outro número** com 55+DDD, diferente do WhatsApp pareado na instância → Ativar teste.
3. Caso webhook verificado, enviar `Oi` novo do número autorizado para o número conectado; percorrer produto, complemento, upsell, retirada, dinheiro, troco, CONFIRMAR. Nenhum pedido real é registrado em teste.
4. No painel, conferir `Último retorno`; para produção, cadastrar pagamentos e taxas, confirmar que o fluxo funciona e contratar homologação mais ampla de webhook.

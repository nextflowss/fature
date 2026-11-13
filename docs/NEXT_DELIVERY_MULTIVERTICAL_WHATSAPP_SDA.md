# Next Delivery — SDA / auditoria multinegócio, horários e Nex WhatsApp

Data: 2026-11-13
App: `6a98364ab4ca69fd47ed8b20` · preview `https://app.base44.com/apps/6a98364ab4ca69fd47ed8b20/editor/preview`.
Checkpoint inicial deste trabalho: `6af7018b8117c867c83e0dff` · commit `9cfdab61cce5c0d15f05d1859ce1d4380205da69`.

## Pedido e riscos
O proprietário solicitou saudação mais natural no WhatsApp com intenções por nicho, SaaS multiempresa para Alimentação, Loja de Produtos e Serviços, seleção do tipo no primeiro cadastro, horários com turnos e pedidos online abertos para testes, além de atendimento efetivo pelo WhatsApp já pareado.
Obrigatório preservar pedidos, preços, caixa, multi-tenant, tokens, instâncias e regras de checkout.

## Estado real conferido (sem alteração de dados por esta auditoria)
- Uma StoreProfile Dgustar VG de `organization_id=nextflows`, `public_slug=dgustar`, is_open=true, `online_closure_mode=open`, delivery/pickup/table=true.
- Opening_hours estava vazio, `enforce_opening_hours` ausente/desativado. Logo, não há bloqueio automático por expediente na Dgustar.
- Payment_methods vazios e delivery_fee_default=null. Não habilitamos uma taxa fictícia e NÃO fizemos lançamento real.
- NexProfile So com `setup_completed=true`.
- NexWhatsAppConnection ativa e status connected, mas `automation_mode`, `test_phone` e webhook_id ausentes: **automação desligada**. Não existe autorização para ativar todo o público.
- Backend logs consultados para `nexWhatsAppCommerce` e `manageNexWhatsApp`: nenhum registro no intervalo consultado; não é evidência de entrega.
- Consulta HTTP ao `getPublicMenu` da URL publicada respondeu HTTP 200, loja aberta, 37 produtos, entrega e retirada indicadas abertas. A versão pública pode não conter os novos campos da prévia antes de publicação.
- Funções novas POST sem login retornam 401 quando autenticam usuário (comportamento esperado), serviço público valida corpo e retorna 400.
- NÃO foi enviada nenhuma mensagem de teste real nem efetuada cobrança/atualização no WhatsApp nesta auditoria.

## Implementado
1. `businessModel.mjs`, `StoreProfile.business_vertical`, `Product.item_kind` e `Product.service_duration_minutes`; food e retail compartilham o pedido com entrega/retirada, retail esconde mesa, services solicita agendamento sem venda e sem cobrança automática.
2. Escolha de tipo em Configurações Gerais. Novas empresas sem StoreProfile são encaminhadas à configuração inicial; o proprietário escolhe o negócio e padrões de canais. A navegação lateral adapta rótulos por nicho, sem alterar histórico de negócios existentes.
3. `openingHoursModel.mjs`: 7 dias, até 4 turnos por dia, turnos overnight (ex.: 18:00–02:00), timezone do Brasil, detecção de expediente e fechamento automático somente quando `enforce_opening_hours=true`. Copiado por função Base44 para evitar dependências externas. `BusinessHoursPanel.jsx` na aba Funcionamento; grava via `manageStoreSchedule` com auth owner e proteção CAS. Agenda padrão não é imposta à Dgustar.
4. `ServiceRequest` com status pending/confirmed/declined/completed/cancelled; `createServiceRequest` público que confere slug/org, serviço ativo, preço real, horário futuro e expediente; idempotência e solicitação sem pagamento. `manageServiceRequests` privado (owner/admin) e `ServiceRequestsPanel` para conferir e aceitar/recusar/concluir, com confirmação manual do cliente. Não cria reservas de calendário automaticamente.
5. `getPublicMenu`: lista serviços ou produtos conforme tipo, com os campos de duração/vertical; `StoreMenu.jsx` abre modal de solicitar serviço para negócios de serviços. `StorefrontProductCard` usa botão apropriado.
6. `createNativeOrder`: impede serviço no carrinho de mercadorias, bloqueia mesa para varejo e exige taxa de entrega realmente configurada em vez de tratar nulo como zero. `CheckoutFlow` apresenta somente pagamentos cadastrados e bloqueia compra com taxa ausente.
7. `manageStoreDetails` preserva o fee nulo e valida tipo de negócio, métodos de pagamento e recursos por empresa. UI oferece escolhas de métodos.
8. `manageMerchantCatalog` (owner/admin, org scoping, whitelist, validação de valores, CAS, nomes/dados de outro tenant inacessíveis) cria/edita grupos, produtos/serviços e complementos; as telas agora usam o endpoint, não escrita direta de entidades admin-only. `manageCatalogPause` aceita somente o owner ou admin para pausas.
9. `nexWhatsAppCommerce/commerceModel.mjs`: `greetingIntent` reconhece bom dia/tarde/noite, oi, olá, ei, e aí, opa etc; `catalogIntent` com vocabulário de alimentação/produtos/serviços, FAQ de horas reais configuradas, apresentação de serviços e link público de agendamento, não confirma agendamento como feito. Carrinho abandona sessão após >2h de inatividade; motor filtra itens por `item_kind` da empresa. OpenAI continua opcional para perguntas abertas, sem alterar preços e checkout.
10. `manageNexWhatsApp` expõe erros de entregas de webhook apenas com dados técnicos genéricos, sem payload/token/telefone. `WhatsAppAutomationPanel.jsx` mostra claramente a automação desativada, instrução do telefone de teste com DDI, último recebimento/resposta e diagnóstico de falhas. `webhookModel.checkoutReady` adapta pré-requisitos para serviços (não exige frete/pagamento se apenas agendamento, mas sim fluxo ativo e recebimento de mensagem de teste). A conexão continua independente do Next OS.

## Verificações
- Baseline: 222 testes automatizados passando.
- Final: **236 testes passando, 0 falhas**.
- `npm run lint` PASS e `npm run build` PASS.
- Bundles esbuild de: `manageMerchantCatalog`, `manageStoreSchedule`, `getPublicMenu`, `createNativeOrder`, `manageNexWhatsApp`, `nexWhatsAppCommerce`, `createServiceRequest`, `manageServiceRequests`: PASS.
- Typecheck global ainda encontra **122 erros preexistentes** fora desta mudança, sem aumento. Não declarar 0 erros TS.
- Nenhuma edição de registros StoreProfile, pagamentos, NativeOrder ou sessão WhatsApp durante o desenvolvimento.
- O teste de turno overnight foi corrigido no arquivo de testes: 18:00–02:00 local cobre 01:59 local e fecha a partir de 02:00; o código estava correto.
- Falta teste autenticado ponta a ponta em celular/navegador com o novo perfil de negócio e submissão de agendamento real. Não afirmar homologado ou pronto em escala.

## GO / NO-GO
- GO para prévia, configuração de perfis, teste simulado de catálogo, seleção de nicho e horários.
- **NO-GO para atendimento WhatsApp geral** antes de informar o outro número de teste em `Integrações → WhatsApp → Atendimento automático`, ativar teste (registra webhook por instância) e receber respostas reais nesse número.
- O pareamento isolado não equivale a automação ativa. No momento, `automation_mode=off/ausente`, portanto mandar “Oi” por outro número não recebe resposta. O dono deverá entrar com número pessoal de teste no UI e selecionar Ativar teste; não compartilhar token.
- Para liberar vendas reais: cadastrar pagamentos aceitos, taxa de entrega e conferir bairros. A Dgustar está aberta para navegação; pedidos de entrega com fee ausente não serão finalizados. Pedidos por mesa seguem regras próprias.
- O módulo de Serviços registra **pedidos de agendamento** pendentes e confirmações manuais. Não há reserva/capacidade multi-profissional, lembrete automático ou pagamento automático. Rate limit e homologação end-to-end são requisitos antes de SaaS de grande escala.
- Sem publicação manual de frontend efetuada nesta auditoria. Código e funções sincronizam com sandbox e aparecem na prévia. A URL publicada pode requerer nova publicação para refletir o frontend recente.

## Rollback
Restaurar `6af7018b8117c867c83e0dff` se houver regressão crítica, ou preferir rollback cirúrgico do módulo afetado; não apagar dados de tenant.

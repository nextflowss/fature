# Next Delivery — PDV 2.0: relatório de implementação e validação

## Objetivo e escopo
Implementação no aplicativo Base44 existente a partir dos prints e do estudo do PDV InstaDelivery, com design escuro próprio e foco em frente de caixa. Sem criar novo app. Preservar Dashboard, Metas, pedidos, relatórios, cardápio online, webhook e histórico InstaDelivery.

## Mudanças entregues
- Tela de PDV em três áreas (cliente/modalidade, cardápio e carrinho/pagamento) no desktop; reorganização vertical e atalho flutuante para o carrinho em telas menores.
- Quatro modalidades: delivery, retirada, balcão express e mesa. Campos obrigatórios e opcionais específicos, com grupo de informações secundárias recolhível.
- Abas para vários pedidos simultâneos, busca de mesa, visualização de mesas abertas, recuperação de comandas.
- Produtos agrupados em categorias e busca por nome/ID, imagens, destaques, personalizador de complementos e observações, carrinho com quantidade e alteração de itens ainda não enviados.
- Pagamento manual em dinheiro (troco), Pix, débito, crédito e múltiplas formas; confirmação explícita do operador antes de marcar pago.
- Cupons cadastráveis e validáveis no servidor por organização: percentual/valor fixo, compra mínima, datas/limite configuráveis no modelo.
- Fluxos de salvar pedido pendente, receber depois sem criar outra venda, finalizar, salvar mesa, enviar itens à produção, fechar comanda, cancelar pedido sem preparo e sem pagamento (motivo exigido).
- O pedido de balcão/delivery/retirada permanece em PosSale com sale_type=counter para compatibilidade, e fulfillment_type captura modalidade correta. Pedidos unificados usam fulfillment_type na visualização.
- Precificação recalculada no servidor a partir do catálogo real; não confiar em valores do navegador; itens enviados à produção preservados e revisões protegidas por updated_date.
- RLS de escrita da entidade PosSale reforçada para admin; leitura por empresa preservada; alteração opcional do endereço padrão só para cliente existente localizado e mediante ação explícita.
- Novos modelos opcionais em PosSale e entidade PosCoupon por organização; sem migração destrutiva dos registros anteriores.

## Principais arquivos
- src/components/delivery/PosPanel.jsx
- src/components/delivery/ProductCustomizer.jsx
- src/components/delivery/pos/posModel.mjs
- src/components/delivery/pos/PosCustomerForm.jsx
- src/components/delivery/pos/PosCatalog.jsx
- src/components/delivery/pos/PosCart.jsx
- src/components/delivery/pos/PosCouponsPanel.jsx
- src/components/delivery/pos/PosPendingSales.jsx
- src/components/delivery/orders/orderBoardModel.mjs
- src/components/delivery/kitchen/kitchenModel.js
- base44/functions/managePosSale/entry.ts
- base44/functions/managePosSale/posRules.mjs
- base44/functions/managePosSale/couponRules.mjs
- base44/functions/managePosSale/pricing.mjs (cópia local da validação do catálogo, pois a plataforma não permite importar de outra função)
- base44/entities/PosSale.jsonc
- base44/entities/PosCoupon.jsonc
- tests/pos-model.test.mjs
- tests/pos-coupon.test.mjs

## Verificações
- Baseline antes da alteração: npm run build PASSOU; npm run lint PASSOU; npm run typecheck FALHOU com 124 erros antigos; 28 testes PASSARAM.
- Após alteração: conferir resultados finais na chamada de teste da entrega (nenhuma manipulação de dados reais nesta etapa).
- Nenhuma operação de venda/pagamento/cancelamento em dados reais foi executada pelo agente.
- Funcionamento visual em iPhone real, impressão física, dois operadores simultâneos, tenant staff e confirmação real de pagamentos: NÃO TESTADOS.

## Limitações e riscos / NO-GO para uso comercial sem homologação
- Pix/cartão são registros de pagamento confirmados manualmente, não integrações de cobrança automáticas.
- Agendamento guarda a data/hora, mas o disparo automático para preparo no horário agendado não foi implementado.
- Controle de estoque verifica saldo, mas ainda não faz reserva/baixa transacional por venda; não declarar controle de estoque concorrente pronto.
- Repetições sequenciais usam client_request_id e CAS, mas ainda não há chave de unicidade garantida em nível distribuído para duas criações simultâneas; homologar sob concorrência.
- Não foram implementados neste pacote: impressão térmica automatizada, QR físico, emissão de NF, caixa completo/abertura/fechamento e motor de conciliação bancária.
- A visualização de mesas abertas não é ainda um mapa completo com mesas livres configuráveis.
- O cadastro de cupons tem regras de expiração no modelo, mas a interface inicial expõe código, tipo, valor, compra mínima e pausa.
- Vendas de delivery/retirada via PDV usam sale_type=counter por retrocompatibilidade; o relatório financeiro legado ainda agrega essas modalidades sob counter e requer filtro específico em uma etapa posterior.
- Produto já salvo pode exigir intervenção se preço/estoque/disponibilidade mudar durante comanda; testar essa condição.
- Não declarar publicação em produção, aceitação de recebimento automático ou autorização real de operador sem evidência.

## Reversão
- Checkpoint anterior: "Antes da reforma de PDV 2.0 - fluxo de mesas, pagamentos e dados preservados" (ID 6af59e00d425ac6cdac53b4c).
- Restaurar pelo histórico do Base44, com cuidado para preservar os registros novos criados depois da alteração. Novo checkpoint desta entrega deverá ser criado após validação final.

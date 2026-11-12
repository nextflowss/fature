# SDA - Usuarios, configuracoes gerais e taxas de entrega

Data: 2026-11-12
App: Next Delivery
Escopo: implementacao incremental, por empresa, seguindo AGENTS.md e SDA do projeto.

## Diagnostico
A tela de configuracoes previa tinha dados da loja e design, mas faltavam abas de usuarios e taxas por bairro. O painel de operacao de pedidos/PDV permitia alteracoes apenas para o superadministrador global; o cliente proprietario nao podia delegar acesso operacional. As flags usadas no InstaDelivery nao existiam como contratos efetivos do Next Delivery. A cobranca de entrega usava apenas taxa fixa.

## Requisitos e decisoes
- Manter Dashboard, Metas, Cardapio, Pedidos, PDV, historico e integracao InstaDelivery inalterados fora das rotas afetadas.
- Isolamento por organization_id e papel no servidor.
- Conta do colaborador usa convite Base44 como usuario regular, nunca senha no proprio painel ou papel global admin.
- Proprietario pode cadastrar equipe, editar flags e dados da propria empresa.
- Cada flag e booleana; desmarcada impede a funcao na API/checkout quando aplicavel.
- Taxa fixa mantida como padrao para lojas existentes; modo taxa por bairro precisa ser ativado explicitamente. Sem modo por km ate integracao de mapas confiavel.
- Nao criar nem enviar convites reais de teste; nao modificar pedidos existentes.

## Alteracoes
- TenantMembership: campos para nome, funcao, convite e seis permissoes, com active e RLS existentes preservados.
- Backend manageTenantUsers: listar equipe, convite de usuario regular, alterar permissoes, inativar, reativar e reenviar convite. Protecao para proprietario e usuario de suporte; rejeita colaborador ativo em outra empresa.
- Backend getMyDeliveryPermissions e requireTenantPermissions: resolvem autorizacoes pelo email autenticado, empresa e membership ativo. Perfis antigos sem flags explicitamente concedidas nao ganham operacao administrativa.
- PDV e Pedidos: servidor verifica permissoes por acao, inclusive pagamento, cancelamento, cozinha e fechamento de mesa; telas exibem controles compatíveis.
- StoreProfile: flags show_whatsapp_button, show_order_notes, show_delivery_fee_on_menu, require_delivery_minimum, auto_accept_online_orders, show_whatsapp_after_order e require_table_phone. Backend manageGeneralSettings aplica apenas chaves booleanas permitidas via compare-and-set.
- Backend manageStoreDetails: edicao de dados do negocio ao proprietario, com whitelist, validacao e verificacao de link curto entre empresas.
- DeliveryZone: bairro/condominio, cidade, taxa, prazo, posicao, ativo, tenant RLS. Backend manageDeliveryZones cria, edita e pausa sem excluir historico.
- StoreProfile.delivery_fee_mode = fixed ou zone. A loja escolhe explicitamente um modo; trocar para zone exige ao menos uma regiao ativa. Regioes cadastradas nao sao apagadas ao voltar para taxa fixa.
- getPublicMenu expõe modo, flags e regioes publicas somente da empresa selecionada. O checkout exige a selecao da regiao ativa somente em zone; em fixed conserva a taxa padrao.
- createNativeOrder recalcula taxa pelo cadastro do servidor, verifica mudanca do modo ou regiao durante o checkout, rejeita regioes pausadas e preserva idempotencia anterior.
- Configuracoes tem abas Gerais, Usuarios, Taxas de entrega, Design do cardapio e Funcionamento. A interface permanece escura e responsiva.

## Caminhos principais
- base44/entities/TenantMembership.jsonc
- base44/entities/StoreProfile.jsonc
- base44/entities/DeliveryZone.jsonc
- base44/entities/NativeOrder.jsonc
- base44/functions/manageTenantUsers/entry.ts
- base44/functions/getMyDeliveryPermissions/entry.ts
- base44/functions/manageGeneralSettings/entry.ts
- base44/functions/manageDeliveryZones/entry.ts
- base44/functions/manageStoreDetails/entry.ts
- base44/functions/manageBoardOrder/entry.ts
- base44/functions/manageKitchen/entry.ts
- base44/functions/managePosSale/entry.ts
- base44/functions/createNativeOrder/entry.ts
- base44/functions/getPublicMenu/entry.ts
- src/components/delivery/users/*
- src/components/delivery/store/GeneralSettingsFlagsPanel.jsx
- src/components/delivery/store/DeliveryZonesPanel.jsx
- src/components/delivery/StorePanel.jsx
- src/components/delivery/PosPanel.jsx
- src/components/delivery/orders/{OrdersBoard,OrderCard}.jsx
- src/components/delivery/pos/{PosCart,PosPendingSales}.jsx
- src/components/delivery/kitchen/PosKitchenDispatch.jsx
- src/components/delivery/CheckoutFlow.jsx
- src/pages/StoreMenu.jsx
- tests/tenant-settings-and-zones.test.mjs

## Verificacoes
- Baseline ANTES: 101 testes passaram; lint e build passaram; typecheck falhou com 98 problemas preexistentes.
- DEPOIS: 118 testes passaram, zero falhas; lint passou; build passou; dez funcoes backend alteradas compilaram no esbuild.
- Typecheck geral ainda falha com os mesmos 98 erros preexistentes; nenhum erro novo em arquivos alterados nesta entrega.
- Testes verificam papeis e flags, NEGACAO cross-tenant simulada, permissoes ausentes, modos fixo/zone, taxa revalidada no servidor, dados e UI.
- Nao foram executados: login real de owner/colaborador, convite real por e-mail, multiusuario simultaneo na producao, compra online de teste e verificacao visual com navegador autenticado/mobile.
- Convites por API Base44 podem depender da permissao da conta autenticada. O codigo nao cria membership se o provedor negar o convite, e apresenta mensagem de falha.
- A interface administrativa autenticada do InstaDelivery nao foi acessada via maquina virtual nesta conversa. O estudo foi baseado nos prints da conversa e em documentacao publica. Por km nao foi implementado.
- Nenhuma zona, colaborador ou pedido real foi criado por este procedimento.
- As flags afetam o checkout do Next Delivery, nao a plataforma InstaDelivery nem iFood.
- Backend e schemas sincronizam na sandbox Base44 conforme gravados; nenhuma publicacao manual do site publico foi iniciada.

## Riscos / Decisao
NO-GO para publicar a nova versao aos clientes sem homologar pelo menos um usuario de cada papel, convite real, flag marcada/desmarcada e checkout com taxa fixa e por bairro. Permissoes antigas foram intencionalmente mantidas restritivas para funcionarios sem grants.
Snapshot para rollback anterior: 6af5f47ec431c1f120bfa634 (commit 869cab92204c99c5a902ac67f244eccc7a7de005).

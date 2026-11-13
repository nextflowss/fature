# SDA — Integrações independentes e design mobile-first

Data: 12/11/2026
Aplicação: Next Delivery
Escopo: organizar conexão UAZAPI em Integrações e aprimorar layout responsivo sem alterar regras de negócio.

## Diagnóstico inicial

- Menu principal do Next Delivery já tinha Integrações (InstaDelivery) e Nex IA.
- O formulário de conexão UAZAPI estava montado dentro de Nex IA > WhatsApp, confundindo infraestrutura de comunicação com identidade e treinamento do assistente.
- A página de integrações tinha um único fluxo InstaDelivery; preservá-lo era obrigatório.
- No mobile, Configurações Gerais usava grid de duas colunas já em 320/360 px, e o campo de busca do cabeçalho expandia até 65vw, comprimindo os controles.
- Padding e cards grandes em celular consumiam área útil; QR em tamanho fixo podia exceder o conteúdo.
- CSS já possuía viewport-fit=cover e tamanho 16px em inputs iOS; foi reforçado sem desabilitar o zoom por gesto.

## Mudanças aplicadas

1. Novo `IntegrationsWorkspace.jsx` com duas abas: **InstaDelivery** (continua executando renderIntegration antigo, sem mudar sua lógica) e **WhatsApp (UAZAPI)**. A aba do WhatsApp monta `NexWhatsAppPanel` apenas para usuário com permissão de editar a loja; backend continua verificando proprietário da organização. Um `SettingsErrorBoundary` isola falhas de renderização.
2. `NexPanel.jsx` agora contém somente **Aprendizado** e **Testar atendimento**. Removido botão/aba de conectar WhatsApp; primeiro acesso e edição focam em personalidade e regras. O campo legado de telefone não é apagado; segue no perfil para compatibilidade, mas não é editado nesse formulário.
3. O arquivo de backend `manageNexWhatsApp`, o nome/ID de instância, o modelo `NexWhatsAppConnection`, as credenciais e o controle por empresa foram **preservados**, de modo que mover a tela não desconecta números nem recria instâncias.
4. Criado padrão CSS compartilhado `.nd-page`, `.nd-tabs`, `.nd-tab`, `.nd-tab--active`, `.nd-safe-top` e `.nd-mobile-safe-bottom`.
5. Revisado dashboard: espaçamento lateral reduzido em telas pequenas; cabeçalho tem título que não empurra ações, botões de 44px, seleção de empresa em linha exclusiva no celular, navegação lateral adaptada à largura e safe areas.
6. Busca rápida no celular usa ícone fixo (sem crescer e comprimir cabeçalho). Ao tocar, aparece um popover com campo de busca; desktop conserva busca visível.
7. Gerais: formulário em uma coluna antes de `sm`, duas colunas conforme espaço, e links do cardápio quebram palavras quando necessário.
8. Integrações InstaDelivery: cartões e informações mais compactos em mobile; ainda contém status, credenciais, webhook, MCP, diagnóstico e histórico. Não houve alteração em rotas, webhooks ou funções de integração.
9. WhatsApp: QR com largura fluida e limite adequado, cartões de conexão em 2 colunas no celular, campos/botões adaptáveis.
10. Nex IA: onboarding, chats e memória com altura/padding compactos em celular; histórico, regras e confirmações permanecem.
11. Navegação e modais permitem zoom por gesto; input/select/textarea com fonte 16px em mobile para impedir foco com zoom automático no iOS.

## Método de design para próximas páginas

- **Mobile-first**, começar pela largura utilizável de 320–390 px e melhorar progressivamente em `sm` (640px), `lg` (1024px), `xl` (1280px).
- **Densidade com legibilidade**: cartões 12px padding no celular e 20px no desktop; gaps 8–12px; texto principal ao menos 14px, inputs 16px em mobile.
- **Navegação visível**: toque mínimo de 44x44px; abas com scroll **somente dentro da barra** quando não couberem. Nunca forçar zoom-out ou desabilitar pinch zoom.
- **Fluxo 1 coluna**: nunca fazer dois campos essenciais competirem por menos de ~150 px cada; usar grid 2+ colunas só quando houver espaço.
- **Overflow intencional**: campos/nomes min-width:0; logos/QR/redimensionamento não extrapolam viewport; tabelas complexas podem ter rolagem interna.
- **Safe areas PWA**: cabeçalho, menu lateral, modais e rodapé respeitam recortes/topo/gestos.
- **Estado e autorização**: páginas com hooks devem ser componentes React isolados; ações administrativas autorizadas no servidor; evitar alterações nas regras de negócio quando mudar layout.

## Arquivos

- src/components/delivery/IntegrationsWorkspace.jsx (novo)
- src/pages/Dashboard.jsx
- src/components/delivery/nex/NexPanel.jsx
- src/components/delivery/nex/NexWhatsAppPanel.jsx
- src/components/delivery/IntegrationPanel.jsx
- src/components/delivery/IntegrationSetup.jsx
- src/components/delivery/QuickNavSearch.jsx
- src/components/delivery/StorePanel.jsx
- src/index.css
- tests/nex-uazapi-connection.test.mjs
- tests/integrations-mobile-layout.test.mjs (novo)
- docs/MOBILE_FIRST_INTEGRATIONS_SDA.md

## Verificações e riscos

- Baseline: 159 testes automatizados aprovados, lint/build aprovados, 123 erros de tipagem preexistentes.
- Resultado: **170 testes aprovados, zero falhas; lint passou; build passou**. Typecheck geral segue com **123 erros preexistentes**, zero erros novos nos componentes alterados.
- Registros, senhas, segredos, empresas, dados financeiros e sessões WhatsApp: **nenhuma mutação**.
- Não foram feitos screenshots nem testes interativos com sessão autenticada em aparelho físico. Homologar iPhone (320/375/390/430px), Android, tablet, desktop e fluxo de troca de aba antes de publicação aos clientes.
- Status do provedor segue dependente de segredos Base44; mover a aba não configura automaticamente UAZAPI.
- Não houve publicação manual do aplicativo público.
- Rollback anterior: checkpoint `6af650d3eb1c0d3b95501fe4` (commit `3be71961ac2d47533094e62a40180570e93f2883`). Preferir reversão apenas das telas e CSS se novas alterações forem feitas depois.


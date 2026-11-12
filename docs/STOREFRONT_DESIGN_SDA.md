# SDA — Personalização do cardápio e sequência de complementos

Data: 12/11/2026
Aplicação: Next Delivery

## Pedido e critérios de aceite

A loja deve escolher imagem de capa, cores, logo (com ou sem fundo), imagem de fundo opcional e dois layouts. Remover botões "+" dos cartões públicos. Permitir ao operador definir a ordem de listas e opções de complementos; o comprador deve avançar por essa ordem e completar as obrigatórias.

## Baseline e diagnóstico

- Antes da mudança: 87 testes automatizados aprovados, lint e build aprovados.
- Typecheck geral não aprovado: 98 problemas preexistentes fora deste escopo.
- Capa e logo existiam no modelo de dados, mas não havia editor de imagem no painel; cores de grupos e boas-vindas e layout não tinham modelo editável.
- O cardápio exibia botões "+" e a seleção de complementos não aplicava toda a ordem configurada.
- Original externo fornecido pelo usuário é referência visual. A implantação não copia nem transforma o logo de uma captura de tela.

## Implementação

- StoreProfile recebeu cores de cabeçalho, grupo, boas-vindas e fundo, fundo da página, imagem de fundo, escolha da base do logo (transparente ou sólida), mensagem de boas-vindas e layout list/grid. Logo e banner existentes foram reutilizados.
- Configurações possui navegação interna para Dados da loja / Design do cardápio / Funcionamento. O editor de design mostra prévia antes de salvar, upload público Base44 de PNG/JPG/WebP com tamanho limitado, botão remover imagem, color picker + hex, formatos de logo e layouts.
- Atualização de design ocorre apenas por manageStoreBranding, que verifica login, admin ou proprietário ativo no TenantMembership da organização, valida lista de campos, cores, URLs e faz compare-and-set pelo updated_date.
- getPublicMenu devolve apenas os campos públicos de design da loja correta, além de grupos e opções ordenados.
- StoreMenu usa o design em /:slug e /:slug/mesa. Cartão público usa texto Pedir, sem símbolo +.
- ProductCustomizer compartilhado com o PDV implementa etapas sequenciais dos complementos e bloqueia avanço quando a seleção obrigatória não foi feita. Mínimo/máximo, disponibilidade, valores e produtos permanecem validados no backend existente.
- ComplementGroupsPanel expõe prioridade da lista, botões para mover complementos para cima/baixo, e salva sort_order das opções.
- Não foram alterados dados de pedidos, estoque, pagamentos, cobranças ou cardápios de outras empresas.
- Não foram alteradas imagens no cadastro da Dgustar nesta implementação; a empresa poderá enviar os arquivos originais.

## Impacto/arquivos

- base44/entities/StoreProfile.jsonc
- base44/functions/getPublicMenu/entry.ts
- base44/functions/manageStoreBranding/entry.ts
- src/components/delivery/StorePanel.jsx
- src/components/delivery/store/StorefrontDesignPanel.jsx
- src/components/delivery/store/storefrontDesignModel.mjs
- src/components/delivery/store/StorefrontProductCard.jsx
- src/pages/StoreMenu.jsx
- src/components/delivery/ProductCustomizer.jsx
- src/components/delivery/ComplementGroupsPanel.jsx
- src/components/delivery/catalog/complementSequence.mjs
- src/components/delivery/store/OnlineChannelControl.jsx (âncora de navegação)
- tests/storefront-design.test.mjs

## Verificação, riscos e publicação

- Testes Node: 101 aprovados (87 anteriores + 14 novos).
- Lint e compilação Vite: aprovados.
- Backend manageStoreBranding compilado individualmente pelo esbuild.
- Typecheck geral ainda possui 98 erros existentes; nenhum erro novo em arquivos deste escopo.
- UI autenticada, upload real com conta owner, aprovação visual em celular e troca de layout em dispositivo real: NÃO EXECUTADOS.
- Não chamar esse recurso de publicado até confirmar publicação na Base44. Nenhum deploy de produção solicitado nesta etapa.
- Antes de publicar, testar upload/remoção/salvamento/recarregamento de imagens, design por tenant proprietário versus usuário da outra loja, fluxo de complementos obrigatório e opcional em delivery/mesa/PDV.
- Checkpoint inicial: 6af5ee65f1c27e973f01440c.

## Reversão

Use checkpoint anterior da Base44. Os campos de design novos são aditivos; não excluem imagens nem valores antigos. Em caso de rollback de frontend, avaliar compatibilidade do schema e arquivo de função antes de abrir a loja pública.

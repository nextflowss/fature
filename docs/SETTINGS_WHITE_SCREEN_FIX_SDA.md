# SDA - Correcao da tela branca em Configuracoes

Data: 2026-11-12
App: Next Delivery
Modo: implementacao

## Sintoma
O usuario informou tela branca ao abrir Configuracoes apos a ultima rodada de funcionalidades.

## Causa identificada pelo codigo
No Dashboard, sections[section]() executa o callback da secao. Em Configuracoes, o callback estava definido como store: StorePanel, onde StorePanel era criado por createStorePanel(ctx) dentro da propria renderizacao do Dashboard. A chamada direta de StorePanel acionava useTenantPermissions, useQuery, useState, useEffect e useMutation no corpo do Dashboard, apenas quando a secao ativa fosse "store". Isso altera a quantidade e ordem de hooks entre renders, infringindo as Rules of Hooks do React e podendo interromper a renderizacao com tela branca. Tambem fazia a identidade da funcao mudar a cada renderizacao do Dashboard.

## Patch minimo
- StorePanel passou a ser export default function StorePanel({selectedOrganization,currentUser}), componente React estavel e independente.
- Dashboard nao usa mais createStorePanel nem executa StorePanel como funcao diretamente; passa a montar um elemento React via store: () => <SettingsErrorBoundary ...><StorePanel .../></SettingsErrorBoundary>.
- O key do limite de erro usa a empresa selecionada; erros nas configuracoes nao precisam desmontar o Dashboard inteiro.
- SettingsErrorBoundary capta falhas inesperadas de renderizacao e oferece tentar novamente e atualizar a pagina.
- Nenhuma funcao backend, entidade, RLS, usuario, taxa, configuracao persistida, pedido ou pagamento foi alterado.

## Baseline e evidencias
- Antes do reparo, verificacao no codigo revelou store: StorePanel e sections[section]() e hooks dentro de StorePanel.
- Checkpoint antes do reparo: 6af5fd649a7629bfd15d9337; git hash 34e9e68c18e16da321bab6c0bc5d9d28edfdf81d.
- Arquivos alterados: src/pages/Dashboard.jsx, src/components/delivery/StorePanel.jsx, src/components/delivery/store/SettingsErrorBoundary.jsx e tests/settings-white-screen-regression.test.mjs.
- Testes automatizados: 121 aprovados, zero falha. Inclui 3 testes de regressao para componente estavel, protecao e preservacao das cinco abas.
- npm run lint: aprovado.
- npm run build: aprovado.
- npm run typecheck: ainda falha com os mesmos 98 erros preexistentes, sem erros novos na area alterada. Erro anterior de Dashboard.jsx (checked em HTMLElement) permanece preexistente, sem relacao com o reparo.
- Validacao autentica no navegador (desktop/mobile, troca de abas, logs de console) NAO EXECUTADA. A ferramenta de edicao nao assume a sessao autenticada do usuario. Nao declarar producao testada.
- Testes com papeis e tenants no servidor continuaram aprovados da suite existente. Nenhuma escrita em dados reais.

## Regressao e decisao
- Rotas e abas preservadas: Gerais, Usuarios, Taxas de entrega, Design do cardapio, Funcionamento.
- Nenhuma mudanca em Dashboard/Metas/Pedidos/PDV fora do modo de renderizacao da secao Configuracoes.
- GO apenas para revisao da previa no Base44; NO-GO para afirmar homologacao em producao sem verificar abertura da tela em conta autenticada.
- Rollback: checkpoint anterior 6af5fd649a7629bfd15d9337. Evitar rollback completo se trabalho posterior tiver sido realizado; preferir reversao cirurgica desses arquivos.

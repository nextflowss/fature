# Next Delivery — Cardápio, pausas, estoque e matéria-prima (SDA)

## Diagnóstico e causa
- Modo: implementação e correção.
- Erro confirmado no código anterior: CategoryForm de `src/components/delivery/ProductsPanel.jsx` renderizava controles copiados do produto usando a variável `canEditInventory` não declarada e campos inexistentes em grupos. Ao abrir o formulário, isso podia lançar ReferenceError e gerar tela branca.
- Outra limitação: o formulário anterior referenciava `Core.UploadPublicFile`, ausente no SDK tipado; o novo fluxo usa `Core.UploadFile`.
- O antigo painel era criado por uma função-fábrica dentro de Dashboard em cada renderização; a seção agora usa um componente estável, com ErrorBoundary. Uma falha futura mostra mensagem de recuperação em vez de tela vazia.
- Foi diagnosticado que estoque anterior era apenas informativo; não havia cadastro de insumo, ficha técnica ou histórico de movimentações.

## Escopo implementado
1. Grupos → Itens → Complementos, com acesso direto aos itens de cada grupo e às listas de adicionais de um produto.
2. Grupos: cadastrar, ordenar, editar, pausar ou reativar sem apagar dados anteriores.
3. Itens: cadastro, foto (upload via SDK), descrição, preço, custo, grupo, destaque, estado, limites de estoque, ficha técnica por unidade e acesso às listas de adicionais; arquivar sem exclusão física.
4. Complementos: listas reutilizáveis vinculadas a produtos; mínimo/máximo de escolhas, valor das opções, pausa individual, retomada e recarga das consultas.
5. Pausas por tempo (1h/3h) ou indeterminadas para grupo, produto, lista e opção; backend com autenticação administrativa, isolamento por organização e CAS por `updated_date`.
6. Disponibilidade respeitada no getPublicMenu, getPublicMenu/StoreMenu, PDV, personalizador de opções e precificação server-side das duas formas de pedido: `createNativeOrder` e `managePosSale`.
7. Matéria-prima: entidade `Ingredient` com unidade, saldo, custo unitário, mínimo e ativo; vínculo de materiais e quantidades por item via `Product.recipe_ingredients`.
8. Ficha técnica: capacidade teórica de produção e custo dos insumos por unidade.
9. Estoque de produtos finais e matérias-primas: entradas, saídas e ajuste por contagem física com histórico `StockMovement` (pending/applied/rejected), solicitação idempotente e validação de saldo/alteração simultânea no backend.
10. Interface responsiva no tema escuro e estados de carregamento, vazios e erro recuperável.
11. Produto, Grupo, Ingrediente, Complemento e Movimentação de Estoque: escrita restrita a administradores; leitura limitada ao tenant (ou administrador). Sem importação nem alteração em massa de registros do negócio.

## Limites confirmados e riscos pendentes
- **Baixa manual:** não foi implementada baixa automática de matérias-primas por venda nem reserva transacional de estoque no checkout. A ficha técnica é para cálculo e o operador registra entradas/saídas; não apresentar estoque conciliado em concorrência como garantido.
- Não há teste de operação com navegador autenticado, celular real e dois operadores em concorrência. O build não equivale a teste de interface nem pagamento real.
- O upload de imagem utiliza o SDK existente, mas não houve teste de arquivo real e de URL pública da imagem.
- Movimentação de estoque usa CAS e histórico de registro; uma falha intermediária pode deixar status pendente para reconciliação. A interface informa a falha e não deve repetir a operação automaticamente.
- Não foram removidos ou migrados produtos, grupos, pedidos, comandas nem integrações InstaDelivery existentes.
- Pausas não cancelam pedidos anteriores e não reduzem quantidades já enviadas à cozinha.
- Nenhuma publicação de versão pública foi acionada; o código está salvo e a prévia está disponível no Base44, enquanto a publicação final depende de homologação operacional.

## Testes
- Antes: lint PASSOU; build PASSOU; typecheck FALHOU com 124 erros preexistentes no app.
- Depois: registrar resultado da última execução abaixo.
- Novos testes `tests/catalog-workspace.test.mjs` cobrem pausas, validação de categorias, cálculo de ficha técnica, movimentação de estoque e RLS.
- Testes anteriores de precificação, cardápio, PDV, transições e painel de pedidos foram preservados.
- Teste de chamadas reais aos provedores externos: NÃO EXECUTADO.

## Versionamento/reversão
- Checkpoint inicial: `6af5a6d9b71257246adb6b84` — antes de corrigir Cardápio.
- Será criado checkpoint da implementação após testes finais.
- Para reverter, usar histórico do app Base44. Atenção a qualquer dado criado pelos usuários após ativar a nova versão.

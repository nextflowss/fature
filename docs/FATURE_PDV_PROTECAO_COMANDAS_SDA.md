# Faturê — lote 01: proteção de comandas e carrinhos
Baseline: 2c28e63c2043c0d926a53228ad1c565daff97283

## Escopo
F01 e parte de F02 da auditoria de 29/11/2026. Sem alterações de schema, ambiente, pagamentos, integrações, preço, permissões ou dados de produção.

- A troca de comanda salva exige confirmação quando há trabalho não salvo. A mesma comanda não é reimportada; uma comanda já aberta em outra aba é selecionada.
- Abrir uma mesa nova a partir de mesa salva usa um carrinho vazio, sem cliente nem identificador de solicitação anterior.
- Fechar aba, sair da seção, trocar empresa, logout e recarregar recebem proteção contra abandono acidental; operações em andamento impedem navegação interna.
- Não foi criado armazenamento de dados de clientes no navegador. A proteção de recarga depende do suporte do navegador a beforeunload; não garante recuperação em encerramento forçado do processo.

## Aceite
Executar node --test tests/*.test.mjs, npm run lint, npm run build e npm run typecheck; verificar no laboratório com dados fictícios: duas mesas, alterações não salvas, confirmação cancelada/aceita, aba simultânea, troca de seção e empresa, reload, pagamento e envio à cozinha. Não publicar sem QA e aprovação.

## Reversão
Descartar a branch/PR não integrado; se posteriormente integrado, reverter o commit pelo fluxo de revisão. Nenhuma variável de ambiente precisa mudar.

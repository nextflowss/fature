# Next Delivery · Alimentação

## Escopo aprovado
Delivery e retirada, balcão e venda rápida, salão com mesas. Prioridade: pedidos e cozinha. Aproveitar NativeOrder, PosSale, catálogo, checkout, autenticação por empresa e relatórios existentes.

## Etapa 1 · Pedidos e cozinha
- Fila operacional por empresa, com filtro de modalidade e estágio: recebido, em preparo, pronto e entregue/servido.
- Pedido do cardápio usa o próprio NativeOrder: nenhuma cópia nem dupla receita. As alterações aparecem no painel existente.
- Balcão e mesas usam lotes de produção dentro de PosSale, independentes de pagamento e fechamento da mesa.
- Ao salvar itens da mesa ou finalizar uma venda, marcar envio pendente. Envio explícito pelo PDV ou pela cozinha: somente quantidades adicionais entram em novo lote.
- Duplo envio não repete itens; alterações concorrentes usam compare-and-set por id e updated_date, sem sobrescrever um preparo mais recente.
- Lotes guardam itens e observações no momento do envio. Reduções de itens já enviados não cancelam produção e bloqueiam novo envio até reconciliação da comanda.
- Consultas paginadas, filtros no servidor, assinatura em tempo real, relógio local sem polling de dados, carregamento, vazio e falha distinguíveis.
- Somente administradores operam os novos controles. Leitura continua limitada à empresa do usuário; administradores mantêm visão global. Não criar papéis ou afrouxar regras atuais.
- Pedidos InstaDelivery continuam no painel e contrato próprios: não enviar alterações ao fornecedor nem interpretar Pronto como entrega confirmada.
- Não enviar vendas históricas à cozinha automaticamente. Somente vendas salvas após esta etapa recebem marcação de pendência; nenhum backfill.

## Próximas etapas (não implementadas nesta entrega)
2. Operação avançada: cancelamento/estorno de itens enviados com motivo e auditoria, expedição e saída para entrega, divisão por praça, impressão, prioridades e metas de preparo.
3. Cardápio alimentar: adicionais e variações com regras, combos, disponibilidade por horário e observações por item.
4. Estoque e custos: insumos, receitas/fichas técnicas, baixa idempotente e CMV, preservando os relatórios financeiros existentes.

## Aceite e regressões
Validar pedido nativo até entrega, mesa com dois envios incrementais, balcão pago com preparo independente, duplo clique/retry, duas telas concorrentes, troca de empresa, usuário sem acesso, reload, rede indisponível e telas estreitas. Pago não equivale a preparado. Cancelado na origem deve sair da fila. Não duplicar faturamento.

## Baseline SDA
Modo: implementação incremental. Ausência comprovada de produção no PDV e monitor conjunto; NativeOrder já possui etapas. Áreas: Dashboard, PosPanel, novos componentes kitchen, PosSale (campos opcionais) e manageKitchen. Não alterar checkout, webhook, cálculos financeiros ou autenticação.
Baseline: árvore git limpa; build executado sem erro; lint preexistente com 2 imports não utilizados em AnalyticsPanels e CheckoutFlow; typecheck preexistente com erros (198 linhas de saída, principalmente componentes UI/auth).
Rollback: remover a entrada de cozinha e os controles/flags novos do PDV; preservar os lotes já salvos e campos opcionais para auditoria. Nenhuma exclusão ou migração em massa. Não reverter pagamentos ou itens comerciais ao reverter o recurso.
## Validação da entrega
- Build: `npm run build` passou (exit 0).
- Lint: os mesmos dois erros de baseline; nenhum novo erro no conjunto novo.
- Typecheck: erros preexistentes permanecem; módulo virtual da função recebeu declaração dedicada, sem desativar a checagem.
- Função: entrada inválida retornou 400; pedido inexistente na empresa retornou 404, sem mutações.
- Não executados: operações com pedidos reais, perfis não-admin/sem login, isolamento com duas contas reais, reload, concorrência real, mobile e regressões financeiras ponta a ponta. Não criar vendas falsas na produção para verificar.
- Decisão SDA: implementação entregue para validação, NO-GO para publicação até aceitar os cenários operacionais e de segurança pendentes. Build não comprova esses cenários.
- Nenhum comando de commit ou publicação do site foi executado nesta entrega. A gravação da função a disponibiliza para validação.
- Os novos campos de produção em PosSale são opcionais; escrita de lotes/revisão e endpoint de cozinha ficam restritos a administradores. As demais regras foram preservadas.

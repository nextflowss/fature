# EVIDA-7 / SDA — migração comercial 0.5

Baseline c09f7ee36604cb669903db406a8d5c07b839ca73, PR #43. Nenhuma mudança na main, PR #41, Base44, dados reais ou VPS. Objetivo integral: paridade funcional sem Deno e sem serviços Base44 no runtime independente.

## Implementação
Quatro handlers canônicos executados no Node 22 por transformação mínima do import de SDK: getPublicMenu, createNativeOrder, manageKitchen (native), manageBoardOrder. Módulos de preço, complementos, disponibilidade, tickets, permissões e transições copiados diretamente do repositório durante build. Adapter de serviço interno com allowlist, transação e escopo por slug ou sessão autenticada; nenhum CRUD genérico exposto. RLS, sem DELETE ou alteração de chaves, rollback de resposta de falha; reserva de ticket e criação na mesma transação. Índices únicos de tentativa/ticket por empresa. Checkout exige tentativa e total confirmado. Frontend StoreMenu, ProductCustomizer e CheckoutFlow original com Vite e adapter HTTP local sem SDK. CSP impede conexões externas. Consulta nativa protegida, resumo financeiro com modelo original; integração de notificação explicitamente skipped.

A migration 002 é aditiva e mantém volume 0.1, contas e sessões. O modelo lab_records é limitado aos seis tipos revisados. Escopo de laboratório: catálogo administrado apenas por fixtures fictícias. Não extrapolar isolamento à aplicação integral.

| Superfície | Estado 0.2 |
|---|---|
| Infra e sessões | Reexecutar prova 0.1 |
| Cardápio público e checkout | Portados; SQL/HTTP e Chromium obrigatórios |
| Delivery, retirada e QR mesa | Portados; dados sintéticos |
| Cozinha nativa e quadro (API) | Portados; UI operacional pendente |
| Recebimentos nativos | Modelo reutilizado; PDV/despesas pendentes |
| Equipe | Inativação/reativação; convite, cadastro, recuperação e demais permissões pendentes |
| Configurações da loja e catálogo | Leitura pública; administração/mídia/estoque pendentes |
| PDV, comandas e caixa completo | Pendente; cozinha POS bloqueada |
| Serviços/agendamento | Pendente, rota não liberada |
| WhatsApp, OpenAI, assinatura, credenciais, webhooks | Pendentes; nenhum envio real |
| Realtime, arquivo, auditoria, relatório, migração de dados | Pendentes |
| Homologação Windows e VPS | Pendentes |

CI executa duas suítes PostgreSQL/HTTP, checkout original em Chromium 390/1440 sem rede externa, persistência e regressão original (507 testes, typecheck/lint/build). Só considerar aprovado após conclusão observada. Provas e prints em fature-independent-evidence. Não substitui QA independente ou paridade integral. Inventário dinâmico e autorização de cada função ainda necessitam revisão.

Sem novas variáveis; senhas de lab existentes em standalone/.env.lab geradas por init-lab.mjs. Mesmo comando Compose do README. Rollback código em worktree no baseline; não destruir volume. Migração aditiva mantém tabelas adicionais sem uso pelo 0.1. Gate NO-GO até paridade, segurança, backup/restauração, homologação local e autorização final.

## Incremento 0.3 — PDV e comandas

Baseline 3791bda (CI 46476729123: 17 testes PostgreSQL/HTTP, checkout real Chromium desktop/mobile, restart, regressões 507). Reutiliza managePosSale, getMyDeliveryPermissions e todas as transições de manageKitchen para POS. Migration 003 aditiva: índices de unicidade por tentativa, mesa aberta e cupom; RLS por organização preservada, escrita limitada a contratos portados; sem DELETE. A API de recebimentos passa a somar nativo + PDV. Casos de teste independentes de concorrência, pagamento dividido, permissão, endereço e revogação. Até CI verde, 0.3 é candidato. A interface do operador e administração de cupons/clientes, estoque, catálogo, integrações e migração de dados continuam pendentes; não é paridade integral. Sem novas variáveis, sem dados reais. Rollback de código em worktree; preservar volume.

## Incremento 0.4 — interface operacional

Reaproveita OrdersBoard, PosPanel, PosReportPanel e o controle de permissões do frontend original em /operacao. Login próprio, token apenas em memória, revogação consultada no servidor e tela limpa ao receber 401. Adapter explícito de consultas, sem acesso genérico a entidades administrativas. Atualização por polling de 8 segundos (não é WebSocket). Cupons: proprietário pode criar/ativar/inativar somente na própria empresa; decisão local explícita para substituir o antigo administrador da plataforma, sem acesso global. Clientes: busca somente por telefone completo. Teste real Chromium do PDV e da revogação da sessão; dados e credenciais gerados somente no lab. Não confundir shell operacional parcial com Dashboard integral. Estoque, catálogo administrativo, despesas, onboarding, integrações, mídia, relatórios restantes e dados reais ainda pendentes. Sem novas variáveis.

## Incremento 0.5 — gestão e agendamentos

Porta dez handlers canônicos: catálogo, pausas, disponibilidade, horários, zonas, identidade visual, dados da loja, regras gerais, solicitação pública e gestão de serviços. Allowlist de leitura/escrita específica por handler, perfil/empresa proprietário, diretório de slugs único e reserva transacional, idempotência de agendamento. A CI valida os fluxos críticos; horário e branding exigem testes adicionais específicos. Mídia externa bloqueada pelo CSP do laboratório; upload/storage não migrado. A UI pública usa o handler de agendamento; telas administrativas completas ainda não conectadas. Sem novas variáveis, dados reais, custos ou deploy.

## Persistência das migrations (correção 0.5)

CI 46478673925: 31/31 SQL/HTTP, checkout real desktop/mobile e operador original aprovados; reinicialização falhou ao reaplicar migration antiga sobre novos tipos de registros. Correção: ledger transacional `lab_schema_migrations`, lock exclusivo, validação final de constraints, adoção segura dos volumes anteriores sem ledger. CI passa a recriar os containers sem apagar o volume e verificar o ledger e solicitações de serviço. Horários e aparência ganham testes explícitos. Estoque administrativo, telas administrativas completas, integrações externas e migração de dados seguem pendentes. Não houve execução no Windows, produção ou agentes independentes. Sem novas variáveis. Aceite final depende da CI.

## Incremento 0.6a — catálogo administrativo (candidato)

A interface original CatalogWorkspace é conectada à sessão de proprietário em /operacao, com grupos, itens, complementos e pausas sobre os handlers 0.5. Os campos de custo e ficha técnica de Product são projetados somente ao proprietário; leitura de Ingredient restrita ao proprietário. Upload, edição de ficha técnica e controle/movimentação de estoque não são liberados nesta fatia. Não simular listas vazias em falhas de consulta. Teste Chromium acrescentado para criação de grupo/item, edição de preço preservando custo, pausa/reativação e ausência do menu no perfil staff. Sem migration, nova variável, alteração da main ou implantação local. CI e QA ainda necessários. NO-GO para produção; restante da etapa 0.6 segue pendente.

## Incremento 0.6b — estoque manual e ficha técnica (candidato)

Baseline abb5ac63: CI push 46720598765, regressão 507/507 e laboratório VPS 32/32 com browser e persistência. Missão FATURE-ENG-006B-001. Implementação pelo ChatGPT/GitHub na branch isolada, não por executor autônomo de engenharia do Next Studio. Rotas dedicadas de insumo e movimento, proprietário da empresa autenticado, transação com lock por organização, revisão otimista, ledger de aplicação imutável, idempotência de movimento e validação de unidades. Reutiliza stockRules do original e o handler de catálogo já portado; ficha técnica validada por organização. Migration 006 aditiva, sem remover dados, sem DELETE; histórico projetado somente para proprietário. UI original Estoque/Matéria-prima e ficha técnica conectada. Upload continua bloqueado; sem baixa automática, reserva em venda ou integração real. Sem novas variáveis; credenciais fictícias geradas pelo init-lab existente. CI acrescenta casos SQL/HTTP, Chromium e prova de persistência. Candidato até CI e QA; NO-GO produção. Rollback do código no commit anterior, preservar volume e não reaplicar migrations antigas sobre o novo esquema; testar rollback em cópia antes de qualquer uso real.

## Incremento 0.6b — baixa e estorno de insumos para pedidos nativos (candidato)
Missão `FATURE-ESTOQUE-NATIVO-TRANSACAO-001` (Next Studio), baseline `4d25930ee5dffb8041a19a8fc6a81147aae26044`. O laboratório independente reaproveita a regra pura de consumo e a proposta verificada de estorno (`985bd30461d34f6a7733d0ffe4e8cc71688a4cb4c36ff25cf403f97a4db3da24`). A primeira entrada do checkout, depois do preço e das permissões existentes, usa os itens aceitos pelo servidor e suas fichas técnicas para baixar insumos. Pedido, número de atendimento, saldo e baixa histórica ficam na mesma transação, sob o lock por organização já utilizado pelo checkout, pelo catálogo e pelo estoque manual. O retorno de tentativa repetida não reaplica baixa.

Cancelamento nativo autorizado restaura apenas movimentos históricos da própria organização e do próprio pedido, mesmo após alteração da ficha ou inativação do insumo. Pedido anterior sem baixa não ganha saldo. Saldo fora da faixa ou histórico inconsistente impede o cancelamento e reverte a transação. Repetição de cancelamento preserva o contrato existente de conflito, sem novo movimento. A unidade do insumo permanece estável se houver baixa nativa histórica, inclusive com saldo zero. O ledger continua protegido contra edição pela role da API. Migration 007 é aditiva: restrição de formato e índices de unicidade para baixa/estorno, sem reescrever saldos ou pedidos.

Escopo: receitas de produtos em checkout nativo, inclusive pedidos enviados pelo QR de mesa; não altera o PDV, não abate estoque de produto acabado nem calcula consumo adicional por complemento. Preserva o limite de estoque de produto já aplicado pela precificação. Sem novas variáveis, serviços pagos, notificações reais, publicação ou dados reais. Voltar o código ao baseline em outra worktree/volume de teste é reversível; **não** rodar a versão anterior sobre uma operação em que já houve baixa real, pois ela não estornaria esse histórico. Não apagar o ledger para reverter. A homologação Docker/Chromium do novo candidato e QA independente ainda são obrigatórios antes de publicar. Produção: NO-GO.

## Escopo acelerado comercial — banco novo e sem WhatsApp (incremento candidato)

Diretriz do proprietário 21/12/2026: criar o Faturê em banco novo, sem importar dados reais do Base44; não ativar WhatsApp, UAZAPI, pareamento por QR/código ou Sofia na primeira entrega. QR de mesas continua funcional. Preservar código legado e dados da origem; nenhum delete, exportação, reconciliação de clientes legados ou ação em produção. O runtime já usa Node/PostgreSQL e o adapter local; as funções reutilizadas são transformadas no build em JavaScript Node, sem SDK/Deno em execução. Separação definitiva das dependências de build e revisão de todos os endpoints ainda pendentes.

Nesta rodada: provisionamento administrativo de empresa, proprietário, equipe inicial e StoreProfile em uma única transação; senha por stdin, hash scrypt, slug/e-mail únicos e rollback de conflito, loja fechada até configurar. Sem cadastro público ou admin pool na API. Tela nativa Loja para proprietário com nome/link/canais/taxa/pedido mínimo/formas de pagamento e controle de abertura; revisão otimista e bloqueio explícito de configuração WhatsApp. Os testes reais de PostgreSQL/HTTP e Chromium existentes incluem novos cenários. Apenas dados fictícios; guardas assertLab permanecem intactos. O CLI somente roda no laboratório autorizado.

Para ensaio: alimentar via stdin de origem privada um objeto JSON com name, slug, owner (email, password), staff opcional (email, password, can_read_orders boolean, permissions boolean por chave conhecida). Executar no banco dedicado de QA, usando o serviço test do compose: `docker compose -p fature-independent-lab --env-file standalone/.env.lab -f standalone/compose.yaml --profile test run --rm --no-deps -T test node src/provision-cli.mjs`. A saída só contém IDs e slug; não guardar senhas em Git/artefatos. Usar credenciais fictícias no laboratório. Para reverter código, voltar ao checkpoint em ambiente dedicado; não apagar organizações após uso real.

Próximos gates do MVP: gestão de equipe pós-provisionamento/recuperação e rate-limiting, administração essencial e imagens, despesas/caixa se oferecidos, conciliação do estoque PDV ou escopo explícito reduzido, build/execução sem dependência Base44, pacote de homologação VPS separado com TLS e credenciais, QA independente, teste de backup e restauração do banco novo (proteção dos futuros clientes), cobrança/onboarding comercial e homologação piloto. Sem importação do histórico. Produção NO-GO até aprovar estes critérios; não confundir CI com publicação.

## Separação de código do backend — incremento candidato

Os 16 handlers e módulos de regras auxiliares, 61 arquivos ao todo, foram extraídos da revisão legada `7a045051052e830af9d55ae66b29dc13472d2b0b`, convertidos para módulos JavaScript ESM quando necessário e versionados em `standalone/ported/`. Os imports do SDK foram substituídos pelo provider local já utilizado. O Dockerfile não copia mais nenhum arquivo do diretório `base44/` e o contexto do build também o exclui. O script prepare-ports passa a verificar/importar os handlers nativos, não transpilar funções do legado. O build Vite falha se incluir o SDK ou cliente legado no bundle independente. A árvore Base44 original permanece intacta para rastreabilidade e rollback; não é fonte de execução. As dependências web do monorepo ainda são instaladas pelo lockfile original; a presença de pacotes legados no lockfile não significa dependência em execução, e o gate do bundle verifica este limite. Alterações futuras do backend independente devem ser feitas em standalone/ported, não sincronizadas automaticamente com o legado. Testes do CI e QA integral da nova revisão ainda obrigatórios; sem deploy.

## Administração de equipe e recuperação assistidas — incremento candidato

O fluxo simplificado permite criar uma equipe posterior pelo CLI administrativo (comando `create-staff`: organization_id, email, password, can_read_orders, permissions), e recuperar acesso sob supervisão (comando `reset-password`: organization_id, account_id, password), ambos com entrada privada por stdin, sem retornar/hash/senha nem expor um endpoint público administrativo. Redefinição exige correspondência empresa/conta, troca hash e revoga todas as sessões na mesma transação, sem reativar usuário inativo. Conta preserva vínculo permanente. Proprietário pode consultar somente equipe daquela empresa e inativar/reativar pela nova tela Equipe; staff não possui esta permissão. Cadastro autônomo, recuperação por e-mail e pagamento automatizado não foram implementados; o modelo inicial proposto é atendimento assistido. CLI continua limitado ao laboratório; procedimentos operacionais de validação de identidade e entrega privada são obrigatórios antes de contas reais. Testes SQL/HTTP e Chromium acrescentados ao CI existente. Não muda schema, workflow, Base44 ou produção.

## FATURE-NOTIFICACOES-001 — eventos transacionais (QA)
- Migration 008 aditiva: eventos persistidos, imutáveis pela role da API, RLS por empresa, vínculo com pedido e chave única por tipo de evento/pedido/empresa. Nenhuma importação ou backfill.
- Checkout emite recebido e, se autoaceito, aceito; cozinha emite aceito, pronto por modalidade, saiu para entrega, entregue/retirado; cancelamento registra depois do estorno. Pagamento e PDV não emitem mensagem. Pedido por mesa gera eventos internos, sem WhatsApp.
- Simulador somente local: `simulated` significa elegibilidade simulada, não mensagem enviada ou pendente para disparo real. Sem números ou textos copiados à tabela. Sem worker/provedor, QR code, Sofia ou credenciais externas. Telefone inválido não impede a operação.
- Feed autenticado `GET /api/commerce/order-events?after=<cursor>` (cursor decimal como string, até 100 eventos, `has_more`), para os perfis autorizados a ler/operar pedidos. Sem exposição pública ou de contato.
- Critérios: eventos em mesma transação; retry/CAS sem duplicação; entrega vs retirada; RLS, sessão revogada, rollback de estoque, replay da migration, persistência pós-restart. Testes unitários e integração no CI. Não equivale a homologação do WhatsApp.
- Próximo incremento: central, popup, alertas sonoros e atraso; entrega real de WhatsApp requer provedor, autorização, consentimento e QA específico. Agendamento de pedidos ainda não implementado.
- Rollback: retornar o código ao checkpoint anterior `583586b` no laboratório; manter migration/tabela aditivas, sem apagar os eventos. Workflow atualizado para 7 migrations; a revisão da allowlist do executor VPS não pode ser presumida.

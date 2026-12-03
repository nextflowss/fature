# Faturê independente — laboratório 0.4

EVIDA-7 / SDA. Branch lab/fature-vps-independente derivada do candidato 02a444614f7d479413626a691e1cdf232cdb2194 (PR #41, 507/507 testes históricos). Não alterar main, Base44, clientes, integrações ou dados reais. Esta etapa é uma prova vertical de infraestrutura e autoridade de acesso, **não** o aplicativo comercial migrado.

## Arquitetura e limites

Node.js 22 + Fastify (ESM JavaScript, TypeScript na próxima evolução) + PostgreSQL 16, Docker Compose em rede interna. API HTTP apenas em 127.0.0.1:17844, banco sem porta publicada. Volume dedicado. O serviço recusa parâmetros fora do lab. Nenhum Deno, SDK Base44, WhatsApp, OpenAI, cobrança ou segredo de produção no backend novo. React/Vite existente fica intacto; ainda não aponta para a nova API.

Autoridade: uma conta canônica única por e-mail, UUID estável, vínculo de empresa não alterável pela role da API; histórico preservado. Tokens opacos aleatórios de 256 bits (somente hash persistido), expiração de 1h, autorização consultada em cada requisição. Login, leitura protegida e inativação usam bloqueio de linha da conta dentro de transação; a inativação revoga todas as sessões na mesma transação. Reativação não restaura tokens. Ações já autorizadas antes da inativação podem terminar antes do commit; nenhuma operação posterior pode usar token revogado. RLS PostgreSQL no modelo de pedidos de laboratório, escopo derivado da conta autenticada e local à transação. Role da API não pode apagar conta, alterar empresa ou gravar pedidos. Proprietário só gerencia colaboradores da própria empresa. Sem transferência ou exclusão física.

## Escopo e dependências

A tabela lab_orders é uma projeção mínima sintética (valor em centavos, status, empresa, autor); não é migração da entidade NativeOrder. A API prova login, me, logout, leitura de pedidos e inativação/reativação. As seis permissões específicas, lojas, papéis de suporte, fluxo de convite, senha/recuperação, rate limiting, TLS, cookies/CSRF, arquivos, realtime, auditoria durável, backup/restauração, todos os fluxos e demais entidades ainda precisam de implementação e revisão. Não conectar frontend ao laboratório comercialmente ainda. Dependências diretas pinadas, porém lockfile transitivo, imagens por digest, análise de dependências, revisão de segurança e execução de E2E completa são gates para produção. Redis/filas ficam para necessidade demonstrada.

## Executar no Docker Desktop (PowerShell, a partir da raiz desta branch)

Apenas se for necessário executar no PC; não exige credenciais do Base44.

```powershell
node standalone/scripts/init-lab.mjs
docker compose -p fature-independent-lab --env-file standalone/.env.lab -f standalone/compose.yaml up --build -d --wait db api proxy
docker compose -p fature-independent-lab --env-file standalone/.env.lab -f standalone/compose.yaml --profile test run --rm --no-deps test
Invoke-RestMethod http://127.0.0.1:17844/health
```

O inicializador gera standalone/.env.lab (ignorado pelo .gitignore), preserva se já existir. Variáveis novas FATURE_LAB_DB_PASSWORD e FATURE_LAB_APP_PASSWORD: 64 caracteres hex aleatórios, distintos, somente para o banco fictício; não imprimir/copiar. Compose injeta FATURE_RUNTIME=lab, PGHOST=db, PGPORT=5432, PGDATABASE=fature_lab, PGUSER=fature_lab_app (API) / fature_lab_admin (testes), PGPASSWORD correspondente, FATURE_LAB_API=http://api:8080 (testes). Nenhuma alteração no .env.local anterior, Docker global, serviços existentes ou VPS. Não trocar senhas de volume existente apenas editando o arquivo; planejar rotação/recriação de lab dedicada.

Para parar, sem apagar histórico/volume: 
```powershell
docker compose -p fature-independent-lab --env-file standalone/.env.lab -f standalone/compose.yaml down
```
Não usar down -v, prune, ou sobrescrever outros projetos. Para rollback de código, retornar ao commit base em outra worktree; nenhuma operação no Base44. O volume é exclusivo do laboratório e não é um backup de produção.

## Fila EVIDA-7

1. Infra/QA: Docker e PostgreSQL reais, testes negativos/concorrência, persistência após restart, regressão original. CI publica inventário estático (arquivos/contagens, não dados).
2. Arquitetura: mapear todas as entidades, funções, SDK, RLS, webhooks, armazenamento, realtime e jobs; escrever matriz de paridade e contratos. Validar referências dinâmicas; inventário automático não é mapa completo.
3. Engenheiro: migrar regras de cardápio, checkout, pedidos, cozinha e financeiro em fatias; preservar cenários 507 e criar testes equivalentes com PostgreSQL.
4. Engenheiro/QA: adapter da interface React e autenticação própria, acesso por papel/empresa/loja, eventos, arquivos; E2E real desktop/mobile e sessões.
5. Integrações: UAZAPI/OpenAI com mocks isolados, depois homologação autorizada sem mensagens/cobranças reais por acidente. Assinaturas e conciliação.
6. Operações: ensaio de migração com dados sintéticos, backup/restore, TLS, domínio, observabilidade, gestão de segredos, versões pinadas e rollback. VPS somente depois do aceite, em ação separada.

Aceite desta rodada: CI Docker real, isolamento, sessão revogada, reativação segura, unicidade e persistência. Regra de release: NO-GO até migração completa, QA independente, homologação e autorização de servidor. Nenhuma promessa de agentes locais executando sem executor acessível.

## Atualização 0.2

A fatia comercial migra quatro handlers, o cardápio e checkout original. O serviço migrate aplica a migration 002 aditiva ao volume existente. A interface pública está em http://127.0.0.1:17844/<slug fictício>; as lojas fictícias são geradas pela suíte de integração. Consulte [MIGRATION-STATUS.md](MIGRATION-STATUS.md). As descrições anteriores da etapa 0.1 são históricas. Nenhuma configuração de produção nem variável nova. Nenhum SDK Base44 utilizado pelo runtime da loja migrada.

O proxy nginx é a única porta publicada (127.0.0.1:17844). A API e o banco ficam exclusivamente na rede interna lab; o proxy tem destino fixo api:8080, sem encaminhamento arbitrário.

## Atualização 0.3

A migration 003 amplia os registros isolados para PDV, cupons e clientes. Os handlers canônicos managePosSale e getMyDeliveryPermissions, mais cozinha POS, passam a executar no runtime independente. Cupons e clientes são preparados como fixtures; administração de cadastro ainda não migrada. Nenhuma variável nova. Consulte MIGRATION-STATUS.md para escopo e gates.

## Atualização 0.4

A rota local /operacao reaproveita as telas originais de pedidos, PDV e relatórios PDV. Autenticação própria com token em memória e polling de sessão, sem fallback Base44. Testes geram contas fictícias em arquivo temporário privado no runner. Migration 004 amplia apenas as políticas de escrita de cupom. Nenhuma variável nova. Não usar credenciais de clientes.

## Atualização 0.5

Migration 005 amplia o conjunto de contratos de gestão e serviços. Os mesmos comandos Compose aplicam a migration aditiva. Slugs globais são reservados em transação sem acesso à configuração de outra empresa. Nenhuma variável nova. A UI administrativa completa e armazenamento de mídia seguem pendentes.

# SDA — Gate de segurança para homologação (30/11/2026)

Base de trabalho: 4451de1a3926e8163f79ad2b9effc34ec0ab1456. Acesso ao aplicativo ativo somente para leitura de metadados. O Base44 apresentou apenas main ativa; User.organization_id e store_id possuem regra de alteração admin-only; NativeOrder e PosSale leem por organização do perfil (ou admin); TenantMembership é separado. Não foi acessado nenhum registro real.

## Decisão arquitetural
Não repetir patches de sincronização entre perfil e vínculo que já reprovaram duas vezes. O ADR local de autoridade por conta e geração foi aprovado como modelo em memória, mas não integrado. A documentação atual do SDK garante atualização condicional com id único e verificação do número atualizado; não garante transação entre registros nem unicidade concorrente de upsert. Não presumir que a versão 0.8.46/0.8.59 instalada ou a atualização de perfil invalida sessão/realtime. Fonte: https://docs.base44.com/developers/references/sdk/docs/type-aliases/entities (updateMany/upsert); https://docs.base44.com/developers/backend/overview/local-dev/local-development-overview. A documentação indica que local dev armazena entidades em memória e encaminha integrações não locais; nunca usar --remote, OAuth, convites ou chamadas externas nesta prova.

## Prova mínima
Executar somente em processo local descartável do candidato, com saída de rede bloqueada e duas organizações/contas fictícias. Não criar outro app Base44 nem modificar main. A prova de capacidade deve registrar versões CLI/SDK/commit, comandos, códigos de saída, resultados positivos e negativos. Não registrar credenciais ou dados retornados.
1. Com dois tokens distintos da mesma conta fictícia A e um da conta B, provar leitura positiva de registro próprio e negativa de registro alheio por get/filter e assinatura realtime.
2. Verificar que conta normal não altera escopo de organização/loja do próprio User por APIs de perfil e entidade. Verificar valor persistido via controle administrativo.
3. Disputar updateMany de um mesmo id e condição original: exatamente um vencedor, releitura coerente, reexecução obsoleta recusada. Demonstrar separadamente se existe provisão única de autoridade; não usar upsert como garantia de unicidade.
4. Revogar colaborador A pelo handler real, sem chamar ensureDeliveryAccess ou atualizar perfil no cliente. Os tokens antigos e assinatura aberta não podem ler dados ou receber eventos posteriores. Depois testar login, recuperação, reativação autorizada, aceite/cancelamento de convite B enquanto A é vigente e resposta perdida.
5. Testar persistência em ambiente de homologação de provedor realmente isolado; base44 dev em memória NÃO prova persistência após reinício. Efeitos em voo e rollback precisam de prova separada.

## Gate
GO apenas para investigação isolada. NÃO VERIFICADO para capacidade real, segurança integrada e publicação. O modelo de autoridade local não foi recuperado byte a byte nesta conversa; não foi criado outro patch de autenticação, schema ou permissões. Se CAS, provisionamento, revogação ou RLS não sustentarem invariantes, escolher uma fronteira de autoridade server-side transacional e migrar somente após prova, plano e autorização específica. Não ocultar botões como mitigação. Manter todas as regressões históricas.

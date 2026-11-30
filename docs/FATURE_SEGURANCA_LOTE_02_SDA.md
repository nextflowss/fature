# Faturê — segurança, lote 02

Baseline: 262fa236f21a15a5252253a5d20a41286ade53f3. Lote anterior: 472/473 testes, lint/build aprovados; única falha confirmada em teste de autorização de UAZAPI, fixture sem Tenant ativo nem e-mail do vínculo. Fixture atualizada sem relaxar o controle.

Os dez endpoints de proprietário (catálogo, pausas, taxas, regras gerais, agendamentos, funcionamento, identidade visual, dados, horários, equipe) agora usam a mesma validação autoritativa de empresa ativa e vínculo único. Preservadas as verificações de versão/organização em gravações, o papel admin de suporte e o contrato de convite. Testes de wiring passam a exigir o novo helper e igualdade de cópias; testes negativos mantêm a negação a funcionários e empresas diferentes.

Não altera RLS, dados, permissões cadastradas, cobrança, segredos ou variáveis de ambiente. Ainda requer revisão das rotas públicas, revogação imediata de sessões RLS, homologação Base44, alertas de segurança e histórico público. Rollback por revert. Sem agentes independentes nem publicação.

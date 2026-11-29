# Faturê — Segurança, lote 01

Baseline 918b40caed099803e6eb78643c3c28cfdbeed98a; CI 465/465, lint/build aprovados (run 46270728419). Branch feat/fature-operacao-independente, PR 41. Risco alto (auth/multiempresa/financeiro). Sem merge, publicação, mudanças na RLS existente ou escrita em dados reais.

## Achados e correção
- Login selecionava o primeiro vínculo e podia presumir a empresa sem Tenant ativo. Novo resolvedor requer um único vínculo ativo (owner/staff) por e-mail e um único Tenant ativo da mesma organização. Não assume tenant em resposta vazia/ambígua. Store ID zero permanece válido para operação nativa. Ao negar vínculo de forma autoritativa, tenta limpar o escopo persistido do próprio usuário; em falha de consulta não altera escopo.
- Permissões de PDV, cozinha, cancelamentos, notificações gratuitas, configurações do Nex e contratação passam a verificar o vínculo vivo e Tenant ativo; não confiam no org do navegador. Perfil admin de suporte preservado. Confirmação/revogação de adicional não permitidas a não-admin antes da leitura de faturamento.
- Frontend exige confirmação explícita do login e identidade/escopo da conta após provisionamento; limpa o cache em caso de falha. Pagamento do agente exige Tenant ativo e resposta mensal não ambígua.
- Cópias por bundle Base44 verificadas por teste; não introduz dependência externa ou variável de ambiente.

## Limites e gate
Não houve teste contra Base44 hospedado. Uma sessão anteriormente autenticada pode continuar a ter claims RLS antigos até revalidar: revogação imediata de leitura direta exige estratégia validada de invalidação de sessão/claims no ambiente de laboratório. Configurações/catálogo e APIs públicas restantes exigem nova revisão. A exposição do histórico público e backups de cliente permanece pendente; não copiar dados reais para testes/relatórios. Alertas privados de secret scanning/dependabot indisponíveis via conector. Typecheck global e testes com perfis reais em lab pendentes. Sem agentes independentes.

Gate: CI, testes negativos sintéticos, revisão de escopo e homologação de usuário/empresa desativados, perfil de suporte, sessão, notificações e RLS. Reversão do código por revert; nenhuma alteração de ambiente.

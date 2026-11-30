# Regularização dos PRs do Faturê — 29/11/2026

## Causa comprovada
A execução 46269400522, sobre 3f2b4d57ab95418f4320ffff6f2ed816e3355df3, concluiu 452 testes: 451 aprovados e 1 falha. Lint e build aprovados. O teste tests/nex-agent-persona.test.mjs:131 exigia montagem incondicional de Nex IA, mas o requisito atual exige contratação confirmada. O teste agora verifica explicitamente o direito do plano, o filtro de menu, a montagem condicional e a ausência de invocação direta do componente. Não desativamos testes nem a proteção do agente.

## Consolidação
- main atual: 90df4874c8dda8310651a729a2e39a9387a25d51, CI aprovado. Atualização de dependências incorporada ao PR 41, PR 37 e PR 39.
- PRs 32–36 são ancestrais do PR 37, confirmado pela comparação de commits. Encerrados como redundantes, sem merge ou exclusão de branches. PR 37: execução 46269439358 aprovada após sincronização.
- PR 39 é independente, serviço externo em laboratório. Execução 46269446924 aprovada após sincronização.
- PR 40: proteção do PDV incorporada no 41, incluindo documento original, componentes, modelo, regressões e navegação. Sem merge na main.
- Acesso ao GitHub Actions restaurado; logs antigos indisponíveis, nova execução contém diagnóstico completo.

## Gate e limites
Aprovação final condicionada à nova execução sobre este commit. Não publicar, não mesclar na main, não enviar WhatsApp real e não cobrar. A homologação funcional e de integração, compatibilidade da fila antiga com o novo agente pago e limpeza do banco continuam pendentes. Não há variáveis de ambiente novas.

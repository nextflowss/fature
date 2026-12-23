# Faturê — etapa 08: contratos compartilhados

Baseline: c38219d3974ad0bc5bcff9ed6cc1400039861b42, 479/479 testes, lint e build aprovados (run 46271636801). Árvore Git não truncada: 475 arquivos; 23 grupos idênticos, 90 arquivos (67 cópias além das fontes). Comparação por SHA do blob, não por nome. Playbook refactor, branch de operação independente.

## Decisão
A fonte canônica é definida no manifesto. Mantemos os arquivos em suas pastas originais por compatibilidade com funções Base44 independentes e aliases de schema exigidos por AGENTS.md. Não assumimos que o empacotamento suporte importações entre diretórios de função. O conteúdo das 90 cópias/fontes existentes não foi alterado; não houve remoção de schemas nem alteração de permissões. Os dois catalogRules distintos não são mesclados: agente e checkout têm diferenças semânticas de normalização, disponibilidade e preço.

- 23 fontes canônicas e 67 destinos registrados. A manutenção não exige editar manualmente todos os módulos.
- scripts/shared-contracts.mjs verifica igualdade byte a byte, detecta cópias novas fora do manifesto, valida caminhos e recusa arquivo ausente. Modo --check somente leitura. --write explícito, só arquivos existentes registrados, após leitura de todos os destinos.
- A suíte de regressões verifica o repositório real e cenários de drift, sincronização idempotente, destino ausente, caminhos inválidos e duplicatas novas. As verificações específicas de segurança e negócio continuam.
- Dashboard: 17 declarações de importação dinâmica -> 8, com registro único compartilhado por lazy e aquecimento de código; Catálogo/Estoque reutilizam o mesmo loader. Chaves, telas, limites de rede e estados de autorização preservados.

## Resultado esperado e limites
67 cópias passam a ser sincronizáveis em uma operação, não 67 arquivos fisicamente excluídos. O manifesto e a infraestrutura de teste adicionam código de manutenção; não alegamos redução de bytes do repositório nem melhora de latência por esta mudança. CI Linux confirma aliases distintos, enquanto sistemas de arquivos sem distinção de maiúsculas podem representar apenas um arquivo. Não foi validado empacotamento/homologação Base44. Restam redundâncias não idênticas, módulos grandes, eliminação definitiva dos endpoints legados e revisão da arquitetura após integração de PRs 37/39.

## Gate e rollback
Checagem automática incluída no glob de testes atual. Sem nova variável de ambiente, biblioteca, acesso a cliente real, agente independente, merge ou deploy. Typecheck global e integração real pendentes. Rollback por revert do commit; revisar diff antes de sincronizar.

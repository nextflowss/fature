# Faturê — estabilização e consolidação

Baseline PR 41: 5549f6ce3599f6e5df9326bcf16ec8ca32807323; proteção do PDV recuperada do PR 40 e8a8d3aeb17033feb54628032804a82f409c3a7d, sem merge na main.

## Alterações
- Proteção de troca de seção, empresa e logout no PDV; reutilização de abas e rascunhos sem persistência de dados pessoais no navegador.
- Pedidos: paginação por offset, validação de empresa/IDs, deduplicação de páginas, aviso explícito de amostra incompleta, médias do filtro corrente, atualização de StoreProfile no refresh de recuperação. O contrato de offset do SDK deve ser homologado em laboratório.
- Catálogo: navegação duplicada retirada.
- Financeiro: respeito à RLS existente de Payable (escritas admin), leitura não presumida e validação de valores ausentes. Portal do proprietário precisa de endpoint autorizado para escrever despesas; não ampliar RLS por conveniência.
- Corrige destino de contato da landing de acordo com rodapé existente.

## Evidência
CI anterior PR 40 run 46221959141 e PR 41 run 46266517261: failure. Logs de job indisponíveis (BlobNotFound/404) e steps vazios; causa exata não comprovada. As correções foram baseadas em revisão de código; nove asserções sintéticas sobre modelo de paginação aprovadas em execução JavaScript. CI, lint, build, typecheck, operação real e limpeza física de histórico ainda pendentes. Não publicar, cobrar nem executar operações de produção. Nenhuma variável de ambiente nova.

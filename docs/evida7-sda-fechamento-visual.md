# SDA — integração visual focal e teste em navegador

Baseline 4451de1a3926e8163f79ad2b9effc34ec0ab1456, PR #41. As entregas do Mission Control 0.8.1 indicam melhorias locais aprovadas em Edge (38/38), mas o conector Windows é somente leitura e os arquivos exatos não foram recuperados. Este patch recria o escopo focal no candidato remoto, preservando marca, estados, pagamentos, permissões e rotas. Não afirma copiar a versão local.

- OrdersBoard/OrderCard: foco visível, alvos mínimos de 44px, indicação textual de status, rótulo de pagamento sem ambiguidade, rótulos de filtro e contraste dos controles especificados.
- IntegrationsWorkspace: navegação de abas por setas/Home/End, foco único, estados de carregamento anunciados; OpenAI continua condicionado ao plano e as integrações ao perfil.
- Gate Chromium isolado: renderiza componentes reais com dados e backend simulados, em 320/390/768/1440px, teclado, contraste do preço, controle de acesso na UI e largura de controles. Bloqueia rede externa e não monta SDK real nem integrações externas. Evidências PNG no artefato do CI. Não é teste de todas as telas, leitores de tela, iPhone físico, RLS ou persistência.
- Prova de segurança real separada em docs/evida7-sda-gate-seguranca.md. Sem alterações de schema, integração real, dados, preços ou variáveis de ambiente permanentes. Playwright-core pinado somente na pasta temporária do CI; sem alteração de package.json/lock. Rollback: reverter o commit no branch de desenvolvimento. GO para revisão local se todos os gates passarem; NO-GO para publicar.

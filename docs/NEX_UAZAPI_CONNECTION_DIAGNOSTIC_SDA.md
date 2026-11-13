# SDA — Correção e diagnóstico de conexão UAZAPI no Next Delivery

Data: 2026-11-12
Aplicação: Next Delivery, Base44 appId 6a98364ab4ca69fd47ed8b20
Modo: implementação cirúrgica

## Contexto do problema
- Proprietário apresentou telas do Next Delivery com erro 502 ao clicar em Conectar WhatsApp: "Não foi possível acessar a UAZAPI. Confira a conexão do servidor".
- Os três segredos da Base44 estavam cadastrados. O proprietário informou que tinha copiado seu Admin Token também para a chave AES-GCM `NEXTDELIVERY_WHATSAPP_TOKEN_KEY`, o que não é um padrão seguro e não gera independência entre credenciais.
- Base44 function logs do manageNexWhatsApp mostraram 8 chamadas 502 e algumas consultas de status 200; a implementação antiga engolia a exceção original de `fetch()` em um catch que retornava mensagem genérica.
- A base de conexões `NexWhatsAppConnection` estava vazia (0 registros). Antes de alterar o segredo, uma segunda consulta confirmou 0.
- Print UAZAPI mostrava Server URL https://next-os.uazapi.com, servidor online, limite de 2 instâncias com 1 ocupada (do Next OS).
- Testes a partir dos sandboxes do Next OS e Next Delivery: HTTPS válido; GET /instance/all sem token retorna HTTP 401 esperado; POST /instance/create sem token retorna HTTP 401 esperado; Node fetch com redirect:error também alcança o servidor e recebe 401.
- **Causa remota específica ainda não confirmada:** para confirmar o token real/URL real dentro da função hospedada é preciso executar o novo diagnóstico autenticado. O erro 502 vem da tentativa de comunicação; chave de criptografia duplicada não explica necessariamente a exceção fetch.

## Referência revisada: Next OS (somente leitura)
- base44/functions/manageWhatsAppConnection/handler.ts
- base44/shared/whatsapp-uazapi.ts
- src/features/os/config/WhatsAppIntegrationPanel.jsx
Fluxo: autorizar admin da empresa -> criar via POST /instance/create com admintoken -> extrair token da instância -> AES-GCM + IV e salvar registro da empresa -> POST /instance/connect com token individual sem phone (QR) ou com phone (código) -> GET /instance/status com token -> POST /instance/disconnect com token. Next OS configura webhook global, o que **não deve ser copiado automaticamente** para o mesmo servidor porque poderia misturar eventos entre os aplicativos. Não foram feitas edições no Next OS.

## Correções
1. Sob condição verificada de 0 conexões registradas, **foi rotacionada a chave AES-GCM do Next Delivery** diretamente no secret manager Base44. Foi gerada por `openssl rand -hex 48`, 96 caracteres hexadecimais. Nenhum token ou chave foi exibido no frontend ou nos relatórios. O `NEXTDELIVERY_UAZAPI_ADMIN_TOKEN` não foi alterado.
2. `serverConfig()` passa a exigir chave de criptografia com 32+ caracteres e **diferente do Admin Token** para `provisioningConfigured=true`.
3. `providerJson()` classifica erros de comunicação em NETWORK_TIMEOUT, DNS_FAILURE, TLS_FAILURE, REDIRECT_BLOCKED, CONNECTION_FAILURE e NETWORK_FAILURE. Autenticação 401/403 recebe AUTH_REJECTED; HTTP inesperado recebe código de status. Logging limita-se a categoria, caminho e método, sem URL ou token. Não foi ampliada exposição das credenciais.
4. Nova operação backend `diagnose` no `manageNexWhatsApp`, restrita ao proprietário ou admin da empresa. Consulta exclusivamente via GET /instance/all com admintoken para verificar URL, Admin Token, chave independente e acesso; **não cria nem desconecta instâncias**. Para a instalação atual, verifica que a URL é a informada no painel UAZAPI. Retorna apenas indicadores booleanos/códigos sanitizados, sem lista de instâncias nem dados privados de outros tenants.
5. `NexWhatsAppPanel.jsx` tem botão `Diagnosticar UAZAPI` e exibe resultados em linguagem clara. Antes de `Conectar WhatsApp`, executa `diagnose` automaticamente; se não houver READY, não chama `provision`.
6. Proteção adicional: consulta a lista de instâncias do servidor antes de criar e detecta nome remoto `nextdelivery-...` já existente sem registro local; cancela criação para evitar perda da vaga restante do servidor em retries incompletos. Não faz reconciliação nem expõe outros registros.
7. Corrigida atualização do estado do painel em falhas de `provision`/`connect`: após sair do estado ocupado, faz nova consulta de status, em vez de bloqueá-la pelo lock local ainda ativo.
8. Mantidos intactos QR Code, código por número, status, reconexão, desconexão, autorização tenant, token individual criptografado, servidor Next OS e outras telas.

## Arquivos alterados
- base44/functions/manageNexWhatsApp/uazapi-connection.mjs
- base44/functions/manageNexWhatsApp/entry.ts
- src/components/delivery/nex/NexWhatsAppPanel.jsx
- tests/nex-uazapi-connection.test.mjs
- docs/NEX_UAZAPI_CONNECTION_DIAGNOSTIC_SDA.md

## Validação
- Baseline: 170 testes automatizados PASS; lint e build PASS; 123 erros antigos de TypeScript.
- Resultado: 173 testes automatizados PASS (0 FAIL), ESLint PASS, Vite build PASS, backend bundle esbuild PASS.
- Typecheck: 123 erros preexistentes, nenhum novo nos arquivos editados.
- Network test sem token da Sandbox via curl/Node: retorna 401 (correto); não certifica autenticação real do Admin Token.
- Não houve teste de criação de instância real, QR real, pareamento ou desconexão real, porque evitar ações de risco sobre instâncias já ocupadas.
- Logs históricos 502 não permitiam concluir erro DNS/TLS/timeout. Novos logs e diagnóstico permitem distinguir falhas em novas tentativas, sem expor secrets.
- Após o diagnóstico chegar em READY, é possível testar criação pelo próprio painel. Se o diagnóstico não chegar em READY, não repetir cliques de criação.

## Decisão e recuperação
- GO para prévia e diagnóstico read-only pelo administrador autenticado.
- NO-GO para afirmar conectividade UAZAPI real sem relatório READY da função hospedada.
- Rollback do código: checkpoint anterior `6af65c1888a2aa8203813158` (git commit `3d7e5ed51832877308880569ca7555e327b70ba2`), mas **não reverter a chave independente para o Admin Token**; não há tokens locais a migrar.
- Não foi editado o Next OS nem criada/desconectada qualquer instância.

# SDA — Correção de REDIRECT_BLOCKED na UAZAPI

Data: 2026-11-12
App: Next Delivery (6a98364ab4ca69fd47ed8b20)
Referência do usuário: captura Integrações -> WhatsApp mostrando REDIRECT_BLOCKED, servidor reconhecido, chave independente válida e Admin Token não validado.

## Diagnóstico e causa
- Antes, `providerJson` chamava `fetch` com `redirect: "error"`. Qualquer resposta HTTP 3xx fazia a chamada falhar antes da validação do Admin Token, categorizada como REDIRECT_BLOCKED, sem acesso ao status/Location. A captura de tela confirmou a categoria; ainda não se sabe para qual endereço a instância autenticada do provedor tenta redirecionar.
- A chave AES-GCM está separada do Admin Token, conforme correção anterior; não há relação direta comprovada entre a chave de criptografia e REDIRECT_BLOCKED.
- URL HTTPS do servidor `next-os.uazapi.com` alcançável no ambiente de sandbox: teste GET /instance/all com token propositalmente inválido retornou AUTH_REJECTED (HTTP 401), como esperado.
- A implementação read-only do Next OS não foi modificada; o modelo de autenticação `admintoken` para criar/listar, token individual para conectar/status/desconectar foi preservado.
- Antes da alteração: 173 testes passaram, lint e build aprovados, 123 erros preexistentes de tipagem. Consulta de entidades do Next Delivery encontrou 0 conexões UAZAPI registradas.

## Correção aplicada
- Arquivo `base44/functions/manageNexWhatsApp/uazapi-connection.mjs`:
  - `fetch` usa `redirect:"manual"`, com no máximo 2 redirecionamentos e um timeout total de 15s.
  - Nova função `resolveProviderRedirect` permite redirecionamentos apenas para a MESMA origem HTTPS da Server URL; não segue redirecionamentos para outros domínios, HTTP, caminhos fora de /instance/ ou URLs com query/fragmento.
  - Para GET, acompanha o redirecionamento autorizado sem mudar operação.
  - Para POST, só aceita 307/308 se for o caminho idêntico com diferença de barra final. Não segue 301/302/303 em operações que podem criar/desconectar instâncias.
  - Erros explícitos REDIRECT_CROSS_ORIGIN, REDIRECT_UNSAFE_PATH, REDIRECT_UNSAFE_METHOD, REDIRECT_NO_LOCATION, REDIRECT_LOOP, REDIRECT_TOO_MANY, REDIRECT_OPAQUE. Nunca expõe token, URL do Location nem corpo de resposta nos logs.
- `base44/functions/manageNexWhatsApp/entry.ts`: diagnóstico marca a existência da resposta HTTP de redirecionamento como alcance de rede, sem confundir isso com autenticação validada.
- Os fluxos do Next Delivery para criação de instância, conexão QR/código, consulta de status e desconexão permanecem intactos, assim como autorização por tenant e token criptografado.

## Testes de regressão e resultados
- `node --test tests/*.test.mjs`: 178 PASS, zero FAIL.
- `npm run lint`: PASS.
- `npm run build`: PASS.
- `npm run typecheck`: 123 erros preexistentes; nenhum novo apontado.
- `esbuild base44/functions/manageNexWhatsApp/entry.ts`: PASS.
- Testes mock: GET 308 na mesma origem com header admin preservado; redirect externo não recebe token; login/rota insegura/query rejeitados; POST 307 canônico permitido, POST 302 ou rota de operação diferente bloqueados; ciclo de redirects e Location ausente tratados.
- Teste de rede real somente leitura sem Admin Token verdadeiro: GET de listagem com token deliberadamente inválido retornou AUTH_REJECTED/401. Nenhuma instância foi criada, desconectada ou alterada.
- **NÃO VALIDADO**: tentativa real autenticada com o Admin Token da Base44, destino específico do redirect, leitura do QR e pareamento no celular. Não afirmar integração pronta até que `Diagnosticar UAZAPI` mostre READY numa sessão autenticada.

## Decisão e segurança
- GO para diagnóstico seguro e prévia do patch.
- NO-GO para atribuir à UAZAPI uma origem/rota exata do redirecionamento sem executar teste autenticado.
- Se retornar REDIRECT_CROSS_ORIGIN: **não** desabilitar a proteção; verificar a URL canônica do provedor e o endereço retornado no servidor, preservando credenciais.
- Se retornar READY: liberar o botão padrão Conectar WhatsApp para a empresa, respeitando limite da instância.
- Nunca configurar webhook global do servidor Next OS via Next Delivery; nenhuma alteração no servidor Next OS ou nas instâncias pré-existentes.
- Rollback: checkpoint pré-alteração `6af65f94207c6772ff5af6b5`, commit `d8d08cdb7a9eb2a1d9cfaac777f5d262043bfe12`.


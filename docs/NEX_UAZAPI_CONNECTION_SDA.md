# SDA — Integração Nex WhatsApp / UAZAPI (Next Delivery)

Data: 2026-11-12
App: Next Delivery (6a98364ab4ca69fd47ed8b20)
Escopo: uma instância UAZAPI por empresa, pareamento QR ou código, consulta do status e desconexão.

## Base/referência
- Foi inspecionado de modo somente leitura o fluxo do Next OS em `manageWhatsAppConnection/handler.ts`, `WhatsAppIntegrationPanel.jsx` e `shared/whatsapp-uazapi.ts`.
- O Next OS usa token admin para criação de instâncias, token individual criptografado AES-GCM, QR/código, refresh e disconnect. **Não foram alterados o código, os dados ou os segredos do Next OS.**
- Foi verificada documentação UAZAPI: `POST /instance/create` + `admintoken`, `POST /instance/connect` com header `token` (sem phone: QR; com phone: pairing), `GET /instance/status`, `POST /instance/disconnect`. Referências: https://docs.uazapi.com/docs/getting-started e https://docs.uazapi.com/docs/authentication.

## Implementação concluída
- Nova entidade `NexWhatsAppConnection`, administração exclusivamente via backend (RLS admin para acesso direto), com `organization_id` e token cifrado (`token_ciphertext`, `token_iv`, key version).
- Backend `manageNexWhatsApp` valida sessão e proprietário da empresa / admin global. Rejeita consultas e comandos para empresas de terceiros.
- `operation=status` faz checagem remota quando configurado; sinaliza quando conexão não foi confirmada no momento.
- `operation=provision` cria uma instância nova com nome prefixado `nextdelivery-` e sufixo SHA256 derivado do identificador da empresa. O mesmo tenant reutiliza sua instância em novas consultas, sem criar uma por clique.
- `operation=connect` suporta `mode=qr` ou `mode=pairing` com telefone DDI+DDD, sem token no browser.
- `operation=refresh` consulta o provedor, sincroniza estado com controle de versão e não muda para disconnected se a rede simplesmente falhar.
- `operation=disconnect` chama endpoint real, confirma sucesso antes da atualização local e não apaga o registro, permitindo novo pareamento.
- Novo painel `Nex IA > WhatsApp` no tema escuro: status, provedor, instância, último 4 dígitos do número, botão Conectar WhatsApp, Gerar QR Code, Usar código, Atualizar status, Desconectar com confirmação.
- Painel gera QR a partir de imagem Base64 OU, se o provedor enviar string de QR bruta no formato `2@...`, por `qrcode.react`. Código de pareamento copiável.
- Auto consulta a cada 5 segundos apenas durante pareamento; quando conectado interrompe. Não existe token UAZAPI, admintoken, chave ou ciphertext no frontend.
- Tela informa corretamente que **pareamento não significa que mensagens são respondidas automaticamente**. Os fluxos de webhook, mensagens recebidas e resposta de IA ficarão para uma etapa própria, após homologação. Nenhuma mensagem foi enviada.

## Segredos Base44
- **Criado de forma automática e segura**, sem exibir o valor: `NEXTDELIVERY_WHATSAPP_TOKEN_KEY` (segredo exclusivo do Next Delivery, 96 caracteres hex gerados criptograficamente).
- **Pendentes** no app Next Delivery:
  - `NEXTDELIVERY_UAZAPI_BASE_URL` = URL HTTPS do servidor UAZAPI que hospedará as instâncias do Next Delivery.
  - `NEXTDELIVERY_UAZAPI_ADMIN_TOKEN` = token administrativo desse servidor.
- Configurar somente pelo painel de secrets do app; nunca adicionar ao código, VITE_*, navegador ou conversa. Sem os dois acima, o botão de criação fica corretamente indisponível.
- Esses nomes são distintos dos segredos do Next OS; nenhuma instância existente no Next OS foi reutilizada, desconectada ou modificada.

## Arquivos
- `base44/entities/NexWhatsAppConnection.jsonc`
- `base44/functions/manageNexWhatsApp/entry.ts`
- `base44/functions/manageNexWhatsApp/tenantAuth.mjs`
- `base44/functions/manageNexWhatsApp/uazapi-connection.mjs`
- `src/components/delivery/nex/NexWhatsAppPanel.jsx`
- `src/components/delivery/nex/NexPanel.jsx`
- `tests/nex-uazapi-connection.test.mjs`
- `tests/nex-agent-persona.test.mjs` (adaptado ao novo painel)
- `package.json` / `package-lock.json` (qrcode.react)

## Evidências/testes
- Baseline antes: 143 testes Node aprovados, lint e build aprovados, 123 erros preexistentes de tipagem.
- Depois: 159 testes Node aprovados, zero falhas; lint e build aprovados; esbuild do backend aprovado.
- Typecheck geral segue com 123 erros anteriores, nenhum novo identificado nos arquivos alterados.
- Casos cobertos em testes com mocks: QR Base64 e texto, código, status conectado/emparelhando/desconectado, headers corretos, error 401/429, recusa cross-tenant, AES-GCM round trip e IV aleatório, não exibir credenciais, instância determinística, não enviar mensagens, separação do Next OS.
- **NÃO TESTADOS**: criação real de instância, leitura de QR real em celular, pareamento real, desconexão de sessão real, webhooks/mensagens, autenticação visual multi-tenant e renderização em browser mobile.
- Não foram criadas instâncias nem enviados SMS/WhatsApp nesta entrega.
- O Backend do Next Delivery e a UI preview sincronizam com arquivos na sandbox; nenhuma publicação manual do frontend foi efetuada.

## Segurança e decisão SDA
- O Next OS pode usar global webhook do provedor; esta entrega não altera webhook global, nem apaga/invalida sessões do Next OS.
- Cada comando depende do membership owner no backend e seleciona credencial exclusivamente pelo `organization_id` verificado, não por instância/token vindo do browser.
- Timeout 15 s, sem redirect HTTP, base URL HTTPS somente via secret, redirecionamentos bloqueados, erros externos não ecoam token.
- No-go para declarar operação WhatsApp em produção enquanto faltarem os secrets do provedor e testes de pareamento real.
- Go para prévia e preparação; conservar demais funcionalidades.
- Rollback anterior: checkpoint 6af6491d29565deb2c08772b, commit ec102708ffd6dfd6834ea92e17701b90c82558b1. Reversão cirúrgica dos arquivos indicados; não remover segredo de criptografia se houver instâncias ativas cifradas.


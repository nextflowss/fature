# SDA — Nex IA: onboarding, identidade e aprendizagem permanente

Data: 2026-11-12
Aplicação: Next Delivery — 6a98364ab4ca69fd47ed8b20

## Pedido
No primeiro uso, a empresa deve dar nome ao seu atendente virtual, definir tom, emojis, concisão e saudação. Depois, proprietário ensina novas orientações pelo chat (inclusive mudança de nome), com confirmação explícita e memória permanente por organização. Atendimento deve soar natural sem se passar por uma pessoa real. WhatsApp será por instância de cada empresa.

## Diagnóstico confirmado
- Antes não existiam entidades Nex, chat do Nex ou integração UAZAPI configurada no Next Delivery; só links WhatsApp e opções de exibição no cardápio.
- O projeto contém entidades StoreProfile, Product e TenantMembership, com frontend React/Vite e backend Base44 Deno. No dashboard todas as seções usam callback render; Nex é componente autônomo dentro de ErrorBoundary (prevenção da tela branca anterior).
- A documentação oficial UAZAPI exige token por instância e webhook autenticado; configuração real precisa de credenciais e processamento confiável. Não há credenciais nem autorização verificada para este app.
- Baseline: 126 testes Node passando; lint e build aprovados; 123 erros de typecheck preexistentes.

## Implementação
- Novo item Nex IA no menu do Next Delivery, com layout escuro responsivo e proteção contra falha de renderização.
- Primeiro acesso: nome, estilo natural/profissional/descontraído, emojis moderados, respostas breves, saudação, número WhatsApp opcional (identificação apenas, não conexão). Prévia ao vivo.
- Perfil durável NexProfile, versionado, isolado por organization_id. Campos de identidade editáveis posteriormente.
- Conversa administrativa com orientações. NexParseInstruction extrai nome e preferências a partir de comandos. Outras orientações explícitas viram regras textuais propostas. Perguntas e cumprimentos comuns recebem resposta, sem virar memória por engano.
- Nenhum comando aplica mudanças diretamente: NexProposal é salvo como pending, vinculado à organização/ator, expires_at=24h, request_id idempotente, revision; Confirmar aplica mudanças ao NexProfile por compare-and-set do updated_date; Cancelar rejeita sem escrita no perfil. Evita propostas simultâneas e clique repetido.
- Memória de empresa: regras aprovadas com status ativo/desativado e autor, incorporadas ao perfil versionado; usuário pode desativar sem apagar histórico.
- Chat de teste: NexConversation + NexConversationMessage persistem histórico por empresa e dono; o backend consulta até 35 produtos ativos disponíveis da empresa, últimas mensagens e regras ativas, e gera resposta com Base44 Core.InvokeLLM (se a integração estiver disponível). Não registra pedidos nem pagamentos.
- Transparência: mensagem inicial e prompt do simulador identificam o atendente como assistente virtual.
- O proprietário autenticado e o superadministrador podem consultar/configurar; funcionários e clientes não podem editar perfil/memória. Todas as entidades Nex têm RLS admin-only; proprietário acessa unicamente por backend, após verificação de TenantMembership da própria organização.
- Nenhum segredo/tok​​en do WhatsApp é enviado ao navegador ou armazenado nesta entrega.
- Dashboard/Metas/Pedidos/PDV/Cardápio/integração InstaDelivery foram preservados.

## Arquivos
- src/pages/Dashboard.jsx
- src/components/delivery/nex/NexPanel.jsx
- src/components/delivery/nex/nexModel.mjs
- base44/functions/manageNex/{entry.ts,nexModel.mjs,tenantAuth.mjs}
- base44/functions/previewNex/{entry.ts,nexModel.mjs,tenantAuth.mjs}
- base44/entities/{NexProfile,NexProposal,NexAdminMessage,NexConversation,NexConversationMessage,NexRule}.jsonc
- tests/nex-agent-persona.test.mjs
- docs/NEX_AGENT_ONBOARDING_SDA.md

## Testes
- node --test tests/*.test.mjs: 143 PASS, zero falhas.
- npm run lint: PASS.
- npm run build: PASS.
- esbuild manageNex e previewNex: PASS.
- npm run typecheck: não passou. 123 erros preexistentes, nenhum novo nos componentes Nex.
- Testes com mock e verificação estática: papéis, isolamento tenant, idempotência, aprovação, parsing do comando natural, status WhatsApp, modelos/prompt.
- NÃO EXECUTADOS: teste de login real como proprietário de outra loja, teste de Save/reload com backend hospedado, chamada real ao Core InvokeLLM, mensagens/QR/pareamento UAZAPI, navegação visual mobile real.

## Limitações e decisão
- O campo telefone não conecta instância. WhatsApp real ainda está NÃO CONECTADO neste app. Mensagens pelo número real e treinamento pelo WhatsApp não estão ativos.
- Memória histórica em funcionamento no simulador; não houve importação de histórico do WhatsApp de terceiros. Aprendizado permanente de orientações fica separado do histórico do cliente.
- A integração ao provedor exigirá credencial segura por empresa, webhook autenticado, deduplicação, fila durável e testes de envio/recebimento. Não inventar estados de conectado nem ativar sem homologação.
- Não executamos publicação manual do frontend nem testamos o site publicado como cliente.
- GO para prévia/avaliação do novo módulo; NO-GO para afirmar atendimento de WhatsApp em produção.

## Rollback
Checkpoint ANTES: 6af6376cea8ffea6342f60c1 (commit f4b1a3726c90f016bd32da689ca9aee6c24b9f72).
Reverter apenas este módulo e import no Dashboard; entidades novas não substituem as entidades de pedidos e lojas existentes.

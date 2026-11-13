# Next Delivery — SDA: identidade visual neutra nas Integrações

Data: 2026-11-13
Aplicação: Next Delivery, ID `6a98364ab4ca69fd47ed8b20`
Checkpoint anterior: `6af67fed06fd81d05d9dbab3`, commit `d4e5818660153b562d3e75f029b822fc4c722164`.

## Solicitação
Remover da interface do sistema as marcas da plataforma de desenvolvimento e do fornecedor de conexão do WhatsApp; especialmente o link “Abrir Base44” na integração OpenAI, o texto “(UAZAPI)” na aba WhatsApp, o cartão “Provedor: UAZAPI” e os diagnósticos. A captura também mostrava falha em “Testar conexão” da OpenAI.

## Inspeção inicial
- Código do aplicativo e conexão com a UAZAPI estavam salvos, sem alterações pendentes no início.
- Os pontos que exibiam essas marcas foram identificados em Integrações, WhatsApp, automação, login e tela de usuários.
- O screenshot da OpenAI confirmava chave cadastrada, modelo `gpt-4.1-mini`, mas erro ao tentar estabelecer comunicação; o backend registrou respostas HTTP 503. Essa evidência não comprova problema com a chave.
- Um teste POST da sandbox à API OpenAI com **token deliberadamente inválido** retornou HTTP 401, sem redirecionamento. Demonstra que a API responde a partir da sandbox, mas não valida a função Deno hospedada nem os segredos reais.
- Baseline de testes: 218 aprovados; lint e build aprovados; 122 problemas antigos de typecheck.

## Mudanças realizadas
1. Aba de Integrações renomeada de “WhatsApp (UAZAPI)” para “WhatsApp”.
2. `NexWhatsAppPanel.jsx` com descrições da instância sem nomes técnicos. Cartão “Canal: WhatsApp” e botão “Verificar conexão”; diagnóstico sem marca; mensagens técnicas passadas por adaptador de rótulos antes de renderizar.
3. `WhatsAppAutomationPanel.jsx` deixa de exibir o nome do fornecedor nos erros.
4. `connectionUiText.mjs` transforma apenas mensagens de exibição para linguagem neutra; nomes de APIs, variáveis, tokens, URLs e integração real **não mudam**.
5. `NexOpenAIStatus.jsx` remove hyperlink para o editor da Base44 e qualquer referência ao construtor nas descrições. Link da OpenAI aparece apenas quando falta a chave; com chave cadastrada exibe apenas a segurança no servidor.
6. Login e painel de usuários com aviso de autenticação neutro, sem prometer alterar o provedor.
7. `previewNex/entry.ts` retorna somente a categoria sanitizada de erro de testes OpenAI e a registra nos logs como código seguro, sem expor token nem payload; `NexOpenAIStatus` exibe erro de conexão `OPENAI_NETWORK` de forma compreensível.
8. Mensagem de configuração da chave `NEXTDELIVERY_OPENAI_API_KEY` em duas funções ajustada para linguagem neutra, sem mudar o nome do segredo.

## Verificações
- Testes de regressão: **222 aprovados, 0 falhas**.
- ESLint: aprovado.
- Build Vite: aprovado.
- Typecheck global: ainda apresenta os **122 erros antigos preexistentes**, nenhum novo nos módulos alterados.
- Adicionado `tests/integration-neutral-branding.test.mjs` para a camada visual, manter a segurança dos tokens e checar o diagnóstico OpenAI.
- Não foram alterados dados reais, sessões WhatsApp, segredos, webhooks nem pedidos.
- A falha de comunicação autenticada da OpenAI ainda **não foi corrigida nem comprovadamente resolvida**. A nova categoria de erro permitirá investigar a próxima tentativa de teste; não afirmar API conectada.
- Escritas sincronizadas com o sandbox remoto; não houve publicação manual.

## Próxima validação
Abrir Integrações → WhatsApp e Integrações → OpenAI na prévia; testar apenas a leitura visual. Para depurar o erro da OpenAI, executar “Testar conexão” autenticado e consultar logs por categoria segura; não exigir que o usuário compartilhe a chave.

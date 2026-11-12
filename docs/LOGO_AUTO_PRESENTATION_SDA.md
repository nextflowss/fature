# SDA — Upload simplificado de logotipo (automático)

Data: 2026-11-12
Modo: Implementação incremental e reversível.

## Solicitação
Remover os controles manuais "Sem fundo" e "Com fundo" do Design do Cardápio. O operador apenas envia o logotipo. Para um arquivo com transparência, preservar automaticamente o canal alfa; para arquivo com fundo opaco, aplicar bordas arredondadas automaticamente.

## Diagnóstico
A UI mantinha seleção manual de modo e cor de fundo do logotipo, impactando a prévia e o cardápio público. Esses controles eram desnecessários porque imagens PNG/WebP preservam seu canal alfa no navegador e CSS de bordas arredondadas recorta automaticamente imagens opacas.

## Alterações
- StorefrontDesignPanel.jsx: removidos seletor de modo e seletor de cor de fundo; explicação de upload atualizada; prévia agora usa contêiner transparente com cantos arredondados.
- StoreMenu.jsx: logotipo usa contêiner transparente + overflow hidden + rounded-2xl, independentemente dos campos legados de modo/cor. Imagem exibida com object-contain para não recortar a arte.
- tests/storefront-design.test.mjs: teste de regressão garante ausência dos controles e aplicação do estilo consistente na prévia e na página pública.
- Mantidos os campos antigos no esquema/API apenas para compatibilidade com perfis existentes, mas são ignorados na renderização do logotipo; nenhuma migração ou escrita em dados reais.

## Evidências
- Node tests: 122 aprovados, zero falhas.
- ESLint: aprovado.
- Build Vite: aprovado.
- Typecheck: ainda apresenta 98 erros preexistentes, nenhum novo identificado nos arquivos alterados.
- UI em navegador autenticado e upload real de PNG transparente/JPG opaco: não executados.

## Riscos / GO-NO-GO
- Aceitação da interface e aparência lógica demonstrada por código + testes de regressão. Prévia disponível no ambiente Base44.
- Não publicar como produção homologada sem teste visual de upload, recarregamento e logo público.
- Efeito importante: JPEG com fundo branco mantém fundo branco; a aplicação somente arredonda seus cantos, não executa remoção automática de fundo.
- Nenhuma alteração de tenant, permissão, pedidos, estoque, cardápio ou pagamentos.

## Rollback
Checkpoint anterior: 6af6019851a79542833033e0. Reverter os 3 arquivos acima caso necessário, sem alterar dados.

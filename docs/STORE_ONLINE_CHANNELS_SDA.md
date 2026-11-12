# Next Delivery — SDA: links públicos e fechamento de pedidos
Data: 2026-11-12

## Diagnóstico
- Antes existia apenas a rota /loja/:slug com entrega e retirada, sem checkout de mesa.
- Não havia fechamento agendado ou fechamento separado por canal.
- Integrações InstaDelivery/iFood são de recebimento de dados, sem API autorizada para encerramento remoto.
- O fluxo do InstaDelivery foi estudado por referências oficiais e pelos prints. Não foi enviado pedido de teste ao estabelecimento.

## Implementação
- Criado controle de canais em Pedidos e Configurações, com Fechar delivery, Fechar tudo, Reabrir, Agendar, Cancelar agendamento e aviso de indisponibilidade de fechamento externo.
- As permissões são validadas no backend para administrador ou proprietário ativo na mesma organização; atualizações da loja usam compare-and-set.
- Criados dois caminhos públicos: /dgustar (delivery/retirada) e /dgustar/mesa (autoatendimento).
- Diferenciado public_slug de slug antigo, preservando os links demonstrativos previamente compartilhados. Loja Dgustar VG: public_slug=dgustar; slug legado=loja-demo.
- Checkout de mesa com número da mesa obrigatório; dados de contato opcionais; pagamento apenas no caixa.
- Pedidos de mesa entram em NativeOrder/Pedidos e na consulta de pedidos QR dentro do PDV, sem duplicação de PosSale.
- Entrega exige nome, telefone e endereço; retirada exige nome e telefone; os totais são recalculados no servidor.
- O encerramento é verificado antes de processar o pedido e novamente antes de persistir.
- URL pública publicada da aplicação verificada por Base44: https://nextdeliverycontrol.base44.app.
- Dashboard, Metas, Cardápio, Pedidos, POS, integrações e histórico existentes foram preservados.

## Testes
- Baseline antes: 66 testes, lint e build aprovados; 100 erros preexistentes no typecheck.
- Depois: 87 testes, lint e build aprovados; 98 erros de tipagem remanescentes fora dos novos componentes.
- Backend compilado isoladamente; nenhuma compra real, pagamento real ou comando externo foi executado.
- Não foi executada simulação visual autenticada no celular nem teste entre múltiplos operadores.
- Pedido por QR fica registrado por pedido, não há fechamento financeiro consolidado da mesa entre origens.

## NO-GO para publicação automática
Antes de disponibilizar aos clientes, conferir telefone, endereço e taxas reais da Dgustar, executar fluxo de pedido em navegador e celular e validar fechamento da mesa e permissões com login real. A versão foi salva na prévia, sem publicar alterações no site público.
Fechamento remoto de InstaDelivery/iFood não foi implementado porque a integração atual não tem permissão de escrita.
Checkpoint anterior: 6af5d18d0cbc680f13dda86c.

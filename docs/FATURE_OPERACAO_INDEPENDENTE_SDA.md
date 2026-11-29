# Faturê — operação independente (EVIDA-7/SDA)

Baseline main: 2c28e63c2043c0d926a53228ad1c565daff97283.

- Retira integração, histórico, consultas e assinaturas legadas das telas; remove painéis e handlers antigos. Endpoints aposentados respondem 410 sem ler ou escrever dados.
- Novo dashboard e financeiro consultam somente NativeOrder e PosSale pagos e Payable. Mantém despesas e funções próprias, WhatsApp, OpenAI, PDV, cardápio, mesas, estoque, usuários e links públicos.
- Recebimento exige payment_status=paid e paid_at; PDV exige finalização. Pagamentos divididos somam centavos e contam a venda uma vez. Registros incoerentes, leitura incompleta ou repetida bloqueiam os totais. Pedidos próprios não distinguem de maneira confiável WhatsApp de cardápio.
- Saldo parcial = recebimentos menos despesas pagas; não equivale a lucro contábil. Limite de segurança de 20.000 registros por entidade; atingir o limite retorna erro, não total parcial.
- Sem alteração de variáveis de ambiente ou preço comercial. Sem merge, deploy ou exclusão no banco. Os schemas ficam até inventário, backup e limpeza isolada do legado por empresa; não excluir entidades compartilhadas, especialmente Customer, Product, Payable, Tenant, StoreProfile, NativeOrder, PosSale.
- Gate: validar todos os testes, lint, build, typecheck e homologação em laboratório. Não publicar com falha. Rollback: reverter commits; não reescrever histórico Git.

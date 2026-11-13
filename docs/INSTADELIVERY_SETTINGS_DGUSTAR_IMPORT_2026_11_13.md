# Next Delivery — importação comprovável de configurações Dgustar a partir de dados InstaDelivery

Data: 2026-11-13 (America/Fortaleza)
App: 6a98364ab4ca69fd47ed8b20
Organização: nextflows; loja InstaDelivery: 135743; Next Delivery StoreProfile: 6ace94e129c115e4d76e9c24.
Checkpoint anterior: 6af741d9afd5a528282ba5c7 (ba8aa5acaa8a2b7d61f77df97c7fa670cdf80ce5).

## Origem e restrição de acesso
- O usuário autorizou consultar a sessão cloud do InstaDelivery, mas **nenhuma ferramenta de navegador autenticado Work / Computer Use está exposta neste chat**. Não afirmar que foi feita leitura da interface de Configurações do InstaDelivery.
- A integração atual `instadeliveryWebhook` importa pedidos, itens, contatos e pagamentos. O `instadeliveryMcp` expõe leitura desses dados **armazenados no Next Delivery**, não credenciais/sessão de acesso ao painel administrativo do InstaDelivery. Nenhum endpoint externo de consulta de ajustes foi encontrado.
- O portal público oficial `https://portal.instadelivery.com.br/vargem-grande` indica Dgustar: `Rua da Liberdade, 120, Centro, Vargem Grande, MA`, pedido mínimo `R$ 7,00` (pesquisa de 13 nov). Uma ficha pública de mapas menciona nº 132; foi priorizado o **registro publicado pelo próprio InstaDelivery e confirmado pela captura fornecida anteriormente**.
- 2.901 pedidos da própria loja `InstaOrder` inspecionados por consultas de até 500 entidades, somente para agregar bairros e taxas; **nenhum dado pessoal de cliente foi exibido ou persistido no relatório**. Valor mais recente observado por bairro é a referência, não uma prova de tarifa vigente na administração.
- 500 registros mais recentes de `OrderPayment`: 308 de código `17` (PIX), 150 de `01` (dinheiro), 38 de `04` (débito) e 4 de `03` (crédito). Correspondência baseada na tabela de códigos tPag NF-e, que esses códigos seguem; **uso registrado não prova que a opção continua habilitada no painel externo**.

## Dados efetivamente gravados no perfil Dgustar
- `address_number: "120"`; `address_district: "Centro"`; os outros componentes do endereço permaneceram.
- `min_order_value: 7`.
- `payment_methods: ["PIX","Dinheiro","Cartão de débito","Cartão de crédito"]`.
- `business_timezone: "America/Fortaleza"`.
- `delivery_fee_mode: "zone"`; `delivery_fee_default: null` preservado.
- `is_open:true`, delivery/retirada, horários automáticos e dados pessoais não foram alterados.
- Logotipo, capa, itens do catálogo, complementos, instância WhatsApp, pedidos e financeiro não foram alterados.

## Bairros criados
A última tarifa observada por bairro nos pedidos foi usada. 20 bairros cadastrados, 19 ativos e 1 inativo. Quando houve mudança histórica, **o valor mais recente** prevaleceu (não média).

| Bairro | Taxa (R$) | Última entrega encontrada | Situação |
| --- | ---: | --- | --- |
| Centro | 3,00 | 2026-11-13 | ativo |
| São Miguel | 3,00 | 2026-11-12 | ativo |
| Rosalina | 4,00 | 2026-11-11 | ativo |
| Canaã I | 5,00 | 2026-11-11 | ativo |
| Santa Maria (Cohab Nova) | 4,00 | 2026-11-12 | ativo |
| São Francisco | 4,00 | 2026-11-12 | ativo |
| Baixa Grande | 4,00 | 2026-11-11 | ativo |
| Fátima (Cascavel) | 5,00 | 2026-11-10 | ativo |
| Canaã II | 5,00 | 2026-11-10 | ativo |
| Açude | 4,00 | 2026-11-10 | ativo |
| Soldadinho | 4,00 | 2026-11-12 | ativo |
| Cerâmica (São José) | 5,00 | 2026-11-07 | ativo |
| BR 222 - Depois do portal | 5,00 | 2026-11-11 | ativo |
| Alagadiço (Alto Alegre) | 5,00 | 2026-11-04 | ativo |
| Cohab (Velha) | 4,00 | 2026-10-26 | ativo |
| Santo Antônio | 3,00 | 2026-10-24 | ativo |
| Residencial São Miguel | 5,00 | 2026-10-17 | ativo |
| Moisinho (São Raimundo) | 5,00 | 2026-10-16 | ativo |
| José Margalhães | 3,00 | 2026-10-16 | ativo |
| Trizidela | 5,00 | 2026-10-06 | **inativo / verificar tarifa atual** |

Captura anterior fornecida pelo usuário mostra e confirma 6 dos bairros/taxas (Açude 4, Alagadiço/Alto Alegre 5, Baixa Grande 4, BR 222 depois do portal 5, Canaã I 5 e Canaã II 5).

## Código e integridade
- `manageStoreDetails/entry.ts` suporta tipos de cartão separados, preservando `Cartão` antigo (compatibilidade).
- `StorePanel.jsx` permite marcar Pix, dinheiro, débito e crédito separadamente.
- `createNativeOrder/entry.ts` valida no **backend** que o pagamento selecionado está habilitado para a empresa; pedidos de mesa mantêm suas regras próprias.
- `nexWhatsAppCommerce/commerceModel.mjs` distingue cartão de crédito e débito e solicita especificação quando a palavra "cartão" está ambígua.
- `tests/instadelivery-payment-import.test.mjs` verifica as quatro formas, o checkout e o motor de atendimento.
- Backend do `getPublicMenu` respondeu HTTP 200 na origem pública, com 37 produtos, 19 bairros ativos, `delivery_fee_mode:zone`, pedido mínimo 7 e 4 métodos exatamente como salvos. Não foi criado pedido real.

## Pendente: não inferir
- **Horários exatos, turnos, dias fechados, feriados e regra automática**: não recebidos pelo webhook; nenhuma leitura administrativa possível nesta execução. Mensagem de boas-vindas antiga mencionava terça a sábado, 14–19h, mas isso **não prova o horário vigente**, então `opening_hours` fica vazio e `enforce_opening_hours` desativado para manter o catálogo aberto para testes.
- Telefone e WhatsApp de atendimento da empresa, CPF/CNPJ e CEP: não substituir ou inventar a partir de dados de clientes ou fontes com nomes similares.
- Taxas extras após 18h, frete grátis por limite, desconto Pix, acréscimo em cartão, tempo de entrega por bairro e configuração de motoboys: precisam ser consultados no painel vigente, não inferidos de histórico. Uma captura anterior exibia acréscimo de 5% no crédito, porém os últimos pedidos com código 03 importados apresentaram `surcharge_value=0`; **não habilitar acréscimo sem confirmar a regra atual no painel**.
- Bairros ainda não presentes no histórico podem existir no sistema externo, e tarifação pode ter mudado depois da última venda observada.
- `Trizidela` está cadastrado para conferência, mas não pode ser escolhido para finalizar delivery até ativação manual após verificação.
- A documentação do InstaDelivery e os prints do usuário mostram seções de Configurações Gerais, Horários, Taxa de Entrega, Formas de Pagamento e Acréscimos. É necessário acessar a sessão logada via **ChatGPT Work / Cloud Browser** para terminar a validação desses campos. Nunca solicitar senha em texto.

## Risco e go/no-go
- GO: usar dados importados como base de teste e navegação, e testar entrega/pagamento dentro das regiões ativas em ambiente de prévia sem cobrança. Os bairros estão visíveis inclusive na origem pública do Next Delivery.
- NO-GO: anunciar sincronização completa com configurações atuais do InstaDelivery, ativar nova política de horário ou acréscimos/descontos sem leitura da administração, enviar pagamentos ou iniciar publicação comercial sem revisão de taxas.
- Reverter exclusivamente as entidades e os módulos de pagamento alterados se necessário. Não excluir pedidos/financeiro.

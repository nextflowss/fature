# SDA — validação de evidência de pagamento do agente

Baseline: 570c13f5f545588cef45bbcbf385699b45fdd6bb, PR 41, CI 46309690233. Modo: implementação isolada no PR rascunho.

Causa reproduzida: a política compartilhada tratava referência e data como valores truthy. Com isso, campos em branco, tipos indevidos ou datas impossíveis podiam liberar o agente. O handler também podia reportar recebimento ou confirmação repetida sem evidência válida.

Aceite: referência textual com 4–120 caracteres úteis (mesmo contrato da confirmação administrativa); timestamp com fuso e data de calendário válida; preservar valor, faixas, competência, RLS, autorização do administrador, notificações gratuitas e revogação. Registros históricos inconsistentes não são modificados ou presumidos pagos: exigem conciliação. A revogação não implica estorno.

Evidência focal: no Node 22.16.0, política original com blob f8fe6e4eaabea6969007d46d991b0044a6db4550: 1/4 aprovado, 3/4 falharam. Política candidata: 4/4 aprovados, sem acesso externo. As cinco cópias registradas devem permanecer idênticas. Handler, SDK, RLS e dados históricos reais ainda precisam de homologação. Os testes focais exercitam o contrato puro e mocks de leitura, não um pagamento real.

Regressão global, lint, typecheck e build: validar no GitHub Actions para o commit desta entrega. NO-GO para merge/deploy antes de homologação, revisão dos registros históricos e demais bloqueios do projeto. Nenhum segredo, variável de ambiente, schema ou preço alterado. Rollback: reverter o commit no branch de desenvolvimento; não publicar uma reversão que reintroduza o defeito sem contenção aprovada.

# KM-BE-008 — Coleta coletiva de ofertas (V1)

## Contrato candidato

POST /offers com Bearer token da Trevvos. Uma oferta por requisição, moeda BRL, valores inteiros em centavos, metros e segundos. UUID v4 estável por evento, reutilizado em caso de reenvio do mesmo conteúdo. O servidor determina o motorista pelo JWT e verifica também a sessão no banco.

Exemplo sintético (datas devem corresponder à autorização vigente e à observação recente):

```json
{
  "eventId": "b8c8b674-54a0-4fab-8ca0-8d80b9db870c",
  "authorizationAt": "2026-12-16T00:00:00.000Z",
  "observedAt": "2026-12-16T00:01:00.000Z",
  "platform": "UBER",
  "cityIbgeCode": "4205407",
  "fareCents": 1850,
  "pickupDistanceM": 1500,
  "tripDistanceM": 7200,
  "pickupDurationS": null,
  "tripDurationS": 900,
  "pickupDistanceSource": "reported",
  "tripDistanceSource": "estimated",
  "pickupDurationSource": null,
  "tripDurationSource": "reported"
}
```

reported significa exibido pela plataforma (não significa distância realmente percorrida); estimated significa estimado pelo KM One. Ausência exige null tanto no valor quanto na origem. Não inferir zero, não somar distâncias incompatíveis, não enviar endereços, coordenadas, OCR, screenshots, IDs externos, dados pessoais de passageiros ou histórico anterior. Campos extras são rejeitados.

Cidade é um código IBGE de sete dígitos informado pelo cliente; nesta etapa apenas o formato é validado, não a existência nem a localização real. Antes de integrar Android, definir fonte confiável da cidade e catálogo de municípios. Valores e horários do cliente não são evidência independente de que uma oferta realmente existiu.

Respostas: 200 recorded ou duplicate; 400 payload inválido ou observação fora da janela de 24h com tolerância futura de 2min; 401 sessão inválida; 403 consentimento atual ausente/revogado ou observação anterior ao consentimento; 409 mesmo UUID com outro conteúdo; 429 limitação de requisições por IP. Os limites numéricos e temporais são iniciais de homologação, não políticas definitivas.

A transação bloqueia a sessão e a linha do motorista para serializar ingestão com logout e revogação. A autorização deve corresponder ao instante vigente devolvido por GET /drivers/me (precisão em milissegundos). A restrição de unicidade protege contra reenvios por motorista; não prova unicidade entre motoristas, nem substitui deduplicação do radar. A autorização atual não permite reenvio de observações anteriores. O cliente deverá registrar a autorização vigente no momento da captura; não consultar e atribuir retrospectivamente autorização a dados antigos.

## Homologação

1. CI: lint, typecheck, unit tests e build.
2. Banco isolado: npm run db:test:migrate; npm run test:e2e.
3. Revisar migration e política de retenção/exclusão, validade de cidade, limites, concorrência e privacidade dos logs.
4. Só depois de aprovação: merge, migration dev e deploy manual.
5. Android: conectar apenas novos registros validados pelo pipeline, sem importação de histórico. Proteger a autorização no momento da captura e do envio, e impedir replay após revogação/logout. Não bloquear o radar em falhas de rede.

Nenhuma coleta do Android ou deploy está incluída neste PR. Não lançar em produção antes das validações e de uma política de retenção e exclusão adequada.

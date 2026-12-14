# ADR 0011 — Trevvos Identity V1

## Estado

Aceito em 12/12/2026 no encerramento do módulo 05, KM-BE-005.8.5. Registra a implementação existente, sem modificar regras ou contratos HTTP.

## Contexto

O KM One precisa autenticar motoristas e registrar autorização de compartilhamento antes da integração Android real. O MVP usa monólito modular e PostgreSQL sem ORM. Motorista e autorização são comportamentos separados da identidade autenticada.

O [ADR 0002](0002-authentication-for-web.md) descreve a estratégia histórica de navegador/.NET. Este ADR documenta a API móvel NestJS, sem definir armazenamento de tokens no navegador ou substituir o desenho web. O histórico de arquivamento e condução manual pelo proprietário permanece nos ADRs 0008 e 0009.

## Decisões

### Google OIDC e UUID interno

- Usar Google OIDC. Android obtém ID token destinado à audience `GOOGLE_CLIENT_ID` e o envia por HTTPS.
- Verificar assinatura, issuer, audience e expiração com `google-auth-library`; canonicalizar issuer para `https://accounts.google.com` após verificação.
- Vincular `(issuer, subject)` ao UUID interno gerado no PostgreSQL, sem usar e-mail ou identificador do motorista como chave. Armazenar e-mail somente se verificado.
- Provisionar idempotentemente, inclusive sob concorrência, com constraint única e transação. ID token Google não é access token Trevvos.

### Nonces de uso único

- Gerar 32 bytes aleatórios em hexadecimal, validade de cinco minutos, persistindo somente hash SHA-256.
- Exigir nonce no ID token verificado e consumir por `UPDATE` atômico condicionado a não consumido e não expirado; rejeitar replay.
- Consumir antes de provisionar usuário/criar sessão. Falha posterior exige novo challenge.

### JWT de acesso

- JWT HS256 de 15 minutos, issuer `trevvos-identity`, audience `trevvos-api`, `sub` com UUID do usuário e `sid` com UUID da sessão.
- Segredo aleatório de 256 bits por ambiente, fornecido como 64 caracteres hexadecimais, sem versionamento e estável entre reinícios.
- Restringir verificação a HS256, issuer/audience esperados, validade e formato das claims exigidas.
- Validação stateless. **Access tokens emitidos permanecem válidos até sua própria expiração**, inclusive após logout, revogação por reutilização ou fim do prazo de renovação da sessão. A janela de até 15 minutos é aceita no MVP; não adicionar consulta de sessão por requisição como correção implícita.

### Refresh e sessões

- Sessão renovável durante prazo absoluto de 30 dias (720 horas), sem estender a data final a cada refresh.
- Refresh token opaco de 32 bytes aleatórios em hexadecimal; persistir somente SHA-256. Alta entropia distingue esse segredo de senha humana.
- Rotação em transação com `FOR UPDATE` na sessão: consumir hash atual e inserir próximo. Índice único parcial garante um token não consumido por sessão.
- Reutilização de token consumido revoga a sessão antes da resposta de falha. Logout revoga a sessão do JWT, limitada ao próprio usuário.
- Android deve serializar refresh e substituir o token após sucesso. Concorrência ou reenvio após resposta perdida podem revogar a sessão e exigir login.
- Reter hashes consumidos enquanto necessários à detecção de reutilização de sessões renováveis. Limpeza ainda precisa de política e implementação.

### Rate limiting em memória

- Throttler local, sem Redis: challenge/login Google com 10 requisições por minuto por IP/rota; refresh com 30.
- Aceitar perda dos contadores em reinícios e ausência de coordenação entre processos. Homologar com um processo/instância ou proteção equivalente na borda; não presumir limite global ao escalar.
- Confiança no proxy deve refletir a topologia Azure e resistir a headers forjados. Ainda não está configurada no bootstrap atual.

### Cadastro de motorista separado

- Login provisiona usuário, sem cadastro automático de motorista. Cadastro explícito em `/drivers/register`, vinculado ao UUID autenticado e único por usuário.
- Cadastro idempotente, inclusive concorrente. Cliente não escolhe o proprietário por ID no corpo.
- Manter Identity/Drivers no monólito, sem novos serviços ou abstrações sem uso imediato.

### Autorização no fluxo de acessibilidade Android

- Integrar o registro ao disclosure/acessibilidade explícito já existente no KM One. Permissão do sistema, login e autorização de compartilhamento são decisões distintas.
- Iniciar desautorizado; registrar timestamp, versão de disclosure e revogação. Exigir versão corrente para autorizar e, na verificação interna, autorização existente, corrente e não revogada.
- Revogação idempotente e restauração por nova autorização válida. Android deve exigir ação explícita e impedir reenvio involuntário de autorização antiga após revogação.
- Integração real ainda precisa de validação. Não há ingestão de ofertas neste release. Quando existir, deverá verificar autorização no servidor; estado do cliente não basta.

## Alternativas e consequências

Não introduzir senha própria, ORM, Redis, microserviços ou revogação de JWT por consulta ao banco nesta entrega. Ampliariam escopo sem necessidade imediata comprovada.

O desenho separa identidade/motorista, reduz consultas por requisição e detecta replay de nonce/refresh persistentemente. Exige coordenação de refresh no cliente e operação compatível com throttler local; aceita a janela de tokens emitidos.

Os 136 testes aprovados incluem 86 unitários e 50 E2E. Google é mockado; aprovação não demonstra primeiro login real ou segurança do armazenamento Android.

Timeouts/isolamento seguem [ADR 0010](0010-isolated-test-database-and-postgresql-limits.md). Pendências e riscos aceitos seguem o [backlog de segurança](../security/identity-v1-release-backlog.md).

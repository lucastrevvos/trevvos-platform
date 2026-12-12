# Trevvos Backend — Identity V1

Backend do KM One no monólito modular Trevvos. O módulo 05 entrega identidade Google, sessões, cadastro idempotente de motoristas e registro da autorização de compartilhamento de ofertas. Próximos módulos: Azure Deployment e integração Android, incluindo o primeiro login real no KM One.

## Arquitetura e requisitos

- Node.js 24, npm, TypeScript 6, ESM, NestJS 12 e Express.
- PostgreSQL Neon; consultas parametrizadas com node-postgres (`pg`) e migrations SQL com dbmate. Sem ORM.
- Vitest e Supertest para testes; Oxlint e Prettier.
- Uma aplicação e um repositório; sem microserviços, Redis ou filas nesta etapa.

| Módulo | Responsabilidade |
| --- | --- |
| `AppModule` | Composição, configuração, rota inicial e liveness |
| `DatabaseModule` | Pool PostgreSQL, queries, transações e encerramento |
| `IdentityModule` | Google OIDC, UUID interno, JWT, nonces e sessões; repositórios injetados por tokens |
| `DriversModule` | Cadastro de motorista e autorização de compartilhamento vinculados ao usuário autenticado |

Identity possui tabelas no schema `identity`; Drivers utiliza `public.drivers` e uma FK para o usuário. Os módulos não consultam tabelas internas de outros módulos diretamente. Consulte os [limites de módulos](../../docs/architecture/module-boundaries.md). Descrições históricas de .NET devem ser lidas no contexto dos ADRs; o legado permanece em `legacy/dotnet`.

Decisões atuais: [ADR 0010](../../docs/decisions/0010-isolated-test-database-and-postgresql-limits.md), [ADR 0011 — Identity V1](../../docs/decisions/0011-trevvos-identity-v1.md) e [backlog de segurança](../../docs/security/identity-v1-release-backlog.md).

## Configuração local

Requer acesso ao Neon e configuração de cliente Google para emitir ID tokens destinados ao backend. O CLI do dbmate já está nas dependências de desenvolvimento; não é necessário instalá-lo globalmente.

Execute os comandos em `src/backend`:

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Preencha o `.env` local ou forneça variáveis externas, que têm precedência sobre o arquivo. Não sobrescreva um `.env` existente nem publique credenciais. Após provisionar o database e aplicar conscientemente as migrations:

```powershell
npm run start:dev
```

### Variáveis de ambiente

| Variável | Uso |
| --- | --- |
| `PORT` | Porta numérica entre 1 e 65535; padrão `3000` |
| `DATABASE_URL` | URL PostgreSQL da aplicação, obrigatória. Usar TLS com validação de certificado e conexão direta no ambiente validado |
| `GOOGLE_CLIENT_ID` | Audience esperada; alinhar ao client ID de servidor/web usado pelo Android |
| `JWT_ACCESS_SECRET` | Segredo exclusivo do ambiente: 32 bytes aleatórios representados por exatamente 64 caracteres hexadecimais |
| `TEST_DATABASE_URL` | URL exclusiva de testes: database `kmone_test`, role `kmone_test_owner`, senha e `sslmode=verify-full` |
| `TEST_DATABASE_HOST` | Hostname autorizado de testes, sem protocolo, porta ou caminho |
| `NODE_ENV` | Definir como `production` na implantação; não substitui build/startup corretos |

O fluxo atual não exige client secret Google. Não confundir ID token Google, JWT Trevvos, refresh token e nonce. Manter o segredo JWT estável entre reinícios e separado por ambiente.

## Build e Quality Gates

```powershell
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm audit --omit=dev
git diff --check
```

`build` gera `dist` e exclui testes. `typecheck` inclui fonte e testes sem emitir JavaScript. `npm test` executa unitários sem banco real; `test:e2e` cria/remove registros no database isolado. Nunca apontar E2E para dados de aplicação.

Na KM-BE-005.8.5, em 12/12/2026, foram executados e aprovados **86 unitários e 50 E2E (136 testes)**. Build, typecheck, lint e auditoria de produção passaram. Google é mockado nos testes de login: isso não comprova integração Android ou login Google reais. Os dois advisories baixos de desenvolvimento têm aceitação temporária no backlog; zero ocorrências no audit não garante ausência absoluta de vulnerabilidades.

Após o build:

```powershell
npm run start:prod
```

Na Azure, configurar Node.js 24, diretório de trabalho, build com dependências necessárias e startup do artefato compilado. `npm start` usa Nest CLI e não é o contrato de um pacote com apenas dependências de produção.

## Migrations com dbmate

As seis migrations SQL existentes estão em `migrations/`:

| Migration | Conteúdo |
| --- | --- |
| `20261209134246_create_drivers.sql` | Tabela inicial de motoristas |
| `20261209152619_create_identity_schema.sql` | Usuários, identidades externas e sessões |
| `20261210193937_create_refresh_tokens.sql` | Histórico de refresh tokens e unicidade do token ativo |
| `20261211154455_create_auth_challenges.sql` | Nonces com validade e consumo |
| `20261211174056_link_drivers_to_identity.sql` | FK e unicidade do vínculo motorista/usuário |
| `20261211180959_add_driver_data_sharing.sql` | Autorização versionada e revogação |

| Comando | Destino e efeito |
| --- | --- |
| `npm run db:status` | Consulta migrations em `DATABASE_URL` |
| `npm run db:migrate` | Aplica migrations pendentes nesse banco; conferir destino e recuperação antes |
| `npm run db:new -- migration_name` | Cria migration; não reescrever migrations aplicadas |
| `npm run db:rollback` | Reverte migration; operação manual com impacto em dados |
| `npm run db:test:migrate` | Valida isolamento e chama dbmate no database de testes |
| `npm run db:test:status` | Valida isolamento e chama status do dbmate no database de testes |

A migration de `drivers.user_id NOT NULL` exige tabela vazia ou plano prévio de preenchimento. Verificar antes de aplicar em destino utilizado; não apagar dados para contorná-la.

### Isolamento de testes

O desenvolvedor confirmou projeto Neon separado, `trevvos-platform-testing`, database `kmone_test`, role `kmone_test_owner`, senha exclusiva e endpoint direto. A branch testing anterior permanece preservada.

`scripts/test-database-guard.mjs` exige as três variáveis de banco antes de qualquer conexão. Normaliza aliases diretos e `-pooler`, rejeita o endpoint da aplicação e confere hostname autorizado, database, role e TLS. Rejeita parâmetros duplicados e sobrescritas de conexão; aceita somente `sslmode` e, opcionalmente, `channel_binding=require`. Sua importação não carrega ambiente nem conecta.

```powershell
node scripts/test-database-guard.mjs
npm run db:test:migrate
npm run db:test:status
npm run test:e2e
```

O primeiro comando apenas valida configuração. O dbmate recebe a URL validada pelo ambiente do subprocesso, sem URL nos argumentos e sem reler o `.env`. Saída bruta é suprimida para proteger credenciais; falhas mantêm código não zero. O guard não comprova permissões remotas ou separação de projetos: a confirmação é operacional.

### Timeouts PostgreSQL antes do deployment

O pool declara `statement_timeout=15000`, `lock_timeout=5000` e `idle_in_transaction_session_timeout=30000`, em milissegundos. **Essas opções do driver não bastaram para aplicar os limites na conexão Neon durante os testes.** A solução validada pelo desenvolvedor foi:

```sql
ALTER DATABASE kmone_test SET statement_timeout = '15s';
ALTER DATABASE kmone_test SET lock_timeout = '5s';
ALTER DATABASE kmone_test SET idle_in_transaction_session_timeout = '30s';
```

Esses comandos já foram aplicados pelo desenvolvedor; não são novas migrations ou execução automática. Antes do deployment, aplicar os mesmos valores ao **database correto da aplicação** e validar uma conexão nova com a role/caminho usados pela aplicação. Não copiar `kmone_test` como destino da aplicação. Renovar as conexões do pool após alterar defaults.

```sql
SELECT
  current_setting('statement_timeout') AS statement_timeout,
  current_setting('lock_timeout') AS lock_timeout,
  current_setting('idle_in_transaction_session_timeout') AS idle_in_transaction_session_timeout;
```

Esperado: `15s`, `5s` e `30s`, ou representações equivalentes. O E2E compara milissegundos e comprova somente testes, não o banco da aplicação. A causa da divergência via driver não foi isolada; não presumir limitação universal do Neon. Ver [ADR 0010](../../docs/decisions/0010-isolated-test-database-and-postgresql-limits.md).

O pool tem cinco conexões, timeout de conexão de 10 segundos e ociosidade de 30 segundos. Erros ociosos geram mensagem estática sanitizada. Não há retries automáticos de escrita.

## Endpoints implementados

Sem prefixo global. Rotas protegidas exigem `Authorization: Bearer <accessToken>`; o cliente não escolhe o proprietário por ID no corpo.

| Método e rota | Autenticação | Entrada | Sucesso |
| --- | --- | --- | --- |
| `GET /` | Pública | — | `200`, texto `Hello World!` |
| `GET /health` | Pública | — | `200`, `{ "status": "ok" }`; liveness sem banco |
| `POST /identity/auth/challenge` | Pública | — | `201`, `{ "nonce": "..." }` |
| `POST /identity/auth/google` | Pública | `{ "idToken": "..." }` | `200`, `{ "accessToken": "...", "refreshToken": "..." }` |
| `POST /identity/auth/refresh` | Refresh no corpo | `{ "refreshToken": "..." }` | `200`, novo par |
| `POST /identity/auth/logout` | Bearer | — | `204`, revoga a sessão do JWT |
| `GET /identity/me` | Bearer | — | `200`, `id`, `email`, `displayName`, `createdAt` |
| `POST /drivers/register` | Bearer | — | `200`, `id`, `userId`, `createdAt`; idempotente |
| `GET /drivers/me` | Bearer | — | `200`, motorista, `dataSharing`, `currentDisclosureVersion` |
| `PUT /drivers/me/data-sharing` | Bearer | `{ "authorized": true, "disclosureVersion": "1" }` ou `{ "authorized": false }` | `204`, autoriza ou revoga |

DTOs de login, refresh e compartilhamento rejeitam propriedades extras. Corpo inválido: `400`; autenticação inválida: `401`; motorista ausente: `404` na consulta/autorização. Revogação é idempotente e retorna `204` mesmo sem autorização prévia. Emissão de tokens/nonces e consulta de dados pessoais usam `Cache-Control: no-store` no sucesso.

Challenge e login Google: 10 requisições/minuto por IP/rota; refresh: 30. Excesso: `429`. Limites em memória por processo; reinícios zeram contadores e réplicas não os compartilham. Proxy/escala são pendências Azure.

## Google OIDC e sessões

1. Android solicita challenge.
2. Usa o nonce no fluxo Google que emite ID token para a audience configurada.
3. Envia o ID token a `/identity/auth/google` por HTTPS.
4. Backend verifica assinatura, issuer, audience e validade; exige nonce válido e o consome atomicamente uma vez.
5. Vincula `(issuer, subject)` a UUID interno estável. E-mail não é chave; somente e-mail verificado é armazenado como e-mail.
6. Cria sessão e devolve tokens Trevvos. ID token Google não é access token da API.

Nonce: 32 bytes aleatórios em hexadecimal, hash SHA-256 persistido, cinco minutos de validade. Replay é rejeitado; falha posterior ao consumo exige novo challenge.

Access token: JWT HS256 de 15 minutos, issuer `trevvos-identity`, audience `trevvos-api`, `sub` (usuário) e `sid` (sessão). Validação stateless, sem consultar sessão a cada requisição.

Refresh: opaco, 32 bytes aleatórios em hexadecimal, somente hash SHA-256 persistido. Rotação em transação com bloqueio da sessão. Reutilização revoga a sessão e impede renovação. Android deve serializar refresh e substituir o token após sucesso; concorrência com token repetido pode revogar a sessão.

Sessão renovável durante prazo absoluto de 30 dias (720 horas), sem extensão por refresh. Logout revoga a sessão atual. Access tokens emitidos continuam válidos até seu próprio `exp`, inclusive após logout, reutilização ou fim do prazo de renovação. Decisão do [ADR 0011](../../docs/decisions/0011-trevvos-identity-v1.md).

## Motoristas e autorização de compartilhamento de ofertas

Login provisiona identidade, sem cadastrar motorista automaticamente. `/drivers/register` cria um motorista por usuário; chamadas repetidas/concorrentes retornam o mesmo cadastro.

Compartilhamento começa desautorizado. Autorizar exige disclosure corrente, atualmente versão `1` do servidor. `dataSharing` expõe `authorizedAt`, `disclosureVersion`, `revokedAt`. A verificação interna `canShareData` exige autorização existente, não revogada e corrente.

O registro se integra ao fluxo de acessibilidade Android existente. Login, permissão do sistema e autorização de compartilhamento são decisões distintas. Integração real ainda será validada. Nova autorização pode restaurar estado revogado; restauração involuntária por comandos antigos está no backlog.

Este release não implementa ingestão de ofertas, matching ou funcionalidades futuras. Um futuro recebimento de ofertas deverá respeitar a autorização no servidor, além da decisão explícita no aplicativo.

## Pendências de release

Testes aprovados não equivalem a deployment Azure ou integração Google/Android real concluídos. Consulte bloqueadores por etapa, riscos aceitos e critérios no [backlog de segurança](../../docs/security/identity-v1-release-backlog.md).

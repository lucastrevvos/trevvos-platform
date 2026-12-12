# ADR 0010 — Isolamento do banco de testes e limites PostgreSQL

## Estado

Aceito em 12/12/2026 na KM-BE-005.8.4. Atualizado na KM-BE-005.8.5 com a descoberta operacional no Neon e a validação do release candidate.

## Contexto

Comparar apenas hostnames não distingue aliases diretos e pooled de um endpoint Neon. Testes e migrations de teste precisam compartilhar validação antes de conectar. O pool precisa tratar erros ociosos sem divulgar detalhes e limitar operações bloqueadas.

## Decisão

- Centralizar em `src/backend/scripts/test-database-guard.mjs`, sem carregar ambiente ou conectar durante a importação. A função carrega o `.env` opcional do backend quando chamada sem configuração explícita, preservando variáveis externas.
- Exigir endpoint diferente da aplicação após normalização de caixa, ponto DNS final e sufixo `-pooler`; hostname autorizado, database `kmone_test`, role `kmone_test_owner`, senha e `sslmode=verify-full`.
- Rejeitar parâmetros duplicados e parâmetros além de `sslmode` e `channel_binding=require`, evitando interpretações distintas ou sobrescrita do destino entre drivers.
- Usar o guard no setup E2E e nos comandos dbmate `migrate`/`status` de teste. O dbmate continua como executor; recebe URL validada por ambiente, sem URL nos argumentos e sem reler `.env`. Saída bruta é suprimida; falhas mantêm código não zero sem detalhes sensíveis.
- Criar manualmente projeto `trevvos-platform-testing`, com credenciais exclusivas e endpoint direto. Não criar recursos automaticamente nem excluir a branch testing anterior. A separação de projetos exige confirmação operacional.
- Preservar pool e transações. Declarar `statement_timeout=15000`, `lock_timeout=5000` e `idle_in_transaction_session_timeout=30000` no `pg`, em milissegundos, sem retries automáticos de escrita.
- Registrar mensagem estática no evento `error` do pool, sem erro bruto, credenciais, URLs ou dados de consultas.

## Descoberta operacional na KM-BE-005.8.5

O desenvolvedor confirmou o projeto separado, a aplicação das seis migrations e 136 testes aprovados. Durante a preparação, os parâmetros de timeout declarados no node-postgres **não foram efetivamente aplicados na conexão Neon durante os testes**.

A solução validada foi configurar os defaults no database de testes:

```sql
ALTER DATABASE kmone_test
SET statement_timeout = '15s';

ALTER DATABASE kmone_test
SET lock_timeout = '5s';

ALTER DATABASE kmone_test
SET idle_in_transaction_session_timeout = '30s';
```

São comandos operacionais já aplicados pelo desenvolvedor, não novas migrations. O código do pool e as seis migrations não foram alterados para registrar esta descoberta.

Suporte das opções na versão instalada do `pg` não comprova aplicação efetiva em cada conexão. A causa específica da divergência não foi isolada; não generalizar como limitação universal do Neon ou node-postgres.

## Requisito antes do deployment

Um operador deve configurar os mesmos limites no database da aplicação, usando o nome real conferido no ambiente. Não copiar `kmone_test` como destino da aplicação, nem registrar URLs ou credenciais na documentação.

Depois da alteração, renovar conexões do pool e consultar por uma conexão nova, com a mesma role e caminho usados pela aplicação:

```sql
SELECT
  current_setting('statement_timeout') AS statement_timeout,
  current_setting('lock_timeout') AS lock_timeout,
  current_setting('idle_in_transaction_session_timeout') AS idle_in_transaction_session_timeout;
```

Esperado: 15s, 5s e 30s, ou representações equivalentes. Validar novamente após trocar role, database, endpoint, pooling ou configuração. Defaults não alteram conexões já abertas; configurações específicas podem ter precedência.

Esse controle bloqueia o deployment Azure até haver evidência no banco da aplicação. O E2E comprova somente o ambiente de testes.

## Consequências e validação

O guard não consulta banco nem verifica permissões remotas. Isolamento do projeto, role exclusiva e endpoint direto são controles operacionais.

Nesta missão o agente executou e aprovou 86 testes unitários e 50 E2E. `should enforce PostgreSQL safety timeouts` consultou os valores efetivos e confirmou 15000, 5000 e 30000 milissegundos em testes. Nenhuma migration ou configuração SQL foi executada pelo agente.

Regras de autenticação, sessões e compartilhamento permanecem preservadas. Ver [ADR 0011](0011-trevvos-identity-v1.md) e [backlog de segurança](../security/identity-v1-release-backlog.md).

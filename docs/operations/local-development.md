# Desenvolvimento local

## Backend (`src/backend`, NestJS + PostgreSQL)

A restrição de construção manual pelo Método DECA (ADR 0008) foi encerrada pelo
[ADR 0013](../decisions/0013-multi-agent-operation-and-deca-boundary-end.md). O backend é
arquitetura ativa e usa os comandos padrão do `package.json`:

```text
npm ci                # instalar dependências
npm run start:dev     # subir a API localmente com watch
npm run lint           # oxlint
npm run typecheck      # tsc --noEmit
npm test               # testes unitários (vitest)
npm run test:e2e        # testes end-to-end (vitest, config dedicada)
npm run build           # nest build
npm run db:migrate       # aplicar migrations pendentes (dbmate)
npm run db:status        # status das migrations
npm run db:test:migrate   # migrations no banco de testes isolado (ver ADR 0010)
```

Use um banco PostgreSQL isolado para testes, conforme
[ADR 0010](../decisions/0010-isolated-test-database-and-postgresql-limits.md); nunca aponte
`db:test:*` para o banco de desenvolvimento ou produção. Segredos (`ML_CLIENT_ID`,
`ML_CLIENT_SECRET`, `ML_KEY_HEX`, segredo do JWT, `DATABASE_URL`) vêm de `.env` local
(ignorado pelo Git) ou do cofre do ambiente; nunca leia nem imprima esses arquivos em sessões
de agente.

## Frontends existentes

Os arquivos e configurações dos frontends foram preservados. Execute os comandos
correspondentes ao `package.json` de cada aplicação em `src/frontend`
(`trevvos-web`, `trevvos-commerce`, `kmone-landing`, `kmone-proxy`). `scripts/dev-frontend.sh`
permanece como atalho existente para o portal deste checkout.

## Isolamento de agentes simultâneos (git worktree)

Para trabalhar em mais de uma missão ao mesmo tempo sem interferência entre agentes, use
`git worktree` em vez de múltiplos clones:

```text
git worktree add ../trevvos-platform-<missao> <branch-da-missao>
```

Cada worktree deve corresponder a exatamente uma missão/branch ativa. Não remova worktrees ou
branches de outra missão sem coordenação explícita (ver
[protocolo de transferência de missões](agent-mission-handoff.md)). Verifique sempre o diretório
de trabalho atual antes de rodar comandos `git`/`npm` — checkouts aninhados ou worktrees trocados
são uma causa real de confusão neste repositório.

## Legado .NET

A solução, os testes, os Compose, o exemplo de ambiente e os scripts históricos estão em [`legacy/dotnet`](../../legacy/dotnet/README.md). Consulte o README do arquivo para validar o legado sem banco. A raiz do monorepositório não contém mais uma solução .NET nem Compose ativo.

O `.env` local ignorado permanece na raiz e não foi publicado. Nenhum serviço, banco ou volume existente foi alterado pela reorganização. Os scripts históricos de build e restore combinavam operações de backend e frontend; não devem ser tratados como comandos atuais de preparação.

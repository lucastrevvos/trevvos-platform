# Trevvos Platform

Monorepositório dos produtos Trevvos, com frontends, documentação e histórico de engenharia preservados.

## Estado do repositório

O backend .NET foi arquivado em [`legacy/dotnet`](legacy/dotnet/README.md). O backend ativo é
uma aplicação **NestJS + TypeScript sobre PostgreSQL sem ORM** (migrations via `dbmate`) em
`src/backend`, construída e evoluída desde a Missão 04.1: identidade (Google OIDC, JWT, sessões
renováveis — [ADR 0011](docs/decisions/0011-trevvos-identity-v1.md)), ofertas coletivas,
insights de mercado e o módulo Commerce (organizações, catálogo, estoque). Canais e OAuth do
Mercado Livre permanecem em branch de feature — [ADR 0012](https://github.com/lucastrevvos/trevvos-platform/blob/d7778f6da3b0b4b50672c3b8c0a46ee00f3891b4/docs/decisions/0012-commerce-mercado-livre-oauth.md).

A restrição original de construir esse backend manualmente pelo Método DECA (ADR 0008) foi
superada pelos fatos e formalmente encerrada pelo
[ADR 0013](docs/decisions/0013-multi-agent-operation-and-deca-boundary-end.md): agentes de IA
já constroem o backend sob as regras de [`AGENTS.md`](AGENTS.md) e da
[constituição do Spec Kit](.specify/memory/constitution.md).

**`main` e as branches de feature divergiram de forma independente**, não em uma relação de
"main congelada, tudo em branch". `main` já contém o backend e a evolução mais recente de
registros privados, privacidade e painel administrativo do KM One, incluindo login Google isolado
em DEV (PR #43); canais de venda e OAuth do Mercado Livre permanecem na branch
`feat/commerce-006-oauth`. Verifique a
divergência real antes de qualquer afirmação sobre o estado de `main` — consulte o
[plano de reconciliação de `main`](docs/operations/main-reconciliation-plan.md), cujos números
devem ser reconferidos a cada consulta, não citados de memória.

## Aplicações e publicação

| Aplicação | Caminho | Tecnologia | Publicação |
| --- | --- | --- | --- |
| Trevvos API | `src/backend` | NestJS / TypeScript / PostgreSQL | Azure Container Apps, ambiente de desenvolvimento (`rg-trevvos-dev` / `ca-trevvos-api-br-dev`) via `backend-deploy.yml` (`workflow_dispatch`, restrito a `main`; já executado com sucesso) |
| Trevvos Web | `src/frontend/trevvos-web` | Next.js / React / TypeScript | Azure Static Web Apps; exportação em `out` |
| Trevvos Commerce | `src/frontend/trevvos-commerce` | React / Vite | Dashboard do proprietário para canais de venda (Commerce) |
| Trevvos Admin | `src/frontend/trevvos-admin` | Next.js / TypeScript | Homologação DEV; [operação](src/frontend/trevvos-admin/README.md) |
| KM One Landing | `src/frontend/kmone-landing` | React / Vite | Azure Static Web Apps; build em `dist` |

Os workflows Azure em `.github/workflows` permanecem independentes entre si. O portal Next.js,
seus ícones e a página de privacidade do KM One foram preservados na reconciliação histórica
em `daa15d8`; versões posteriores continuam em `main`. A configuração de proxy
existente foi preservada. O backend tem workflows próprios: `backend-ci.yml` (lint, typecheck,
testes, build e integração contra PostgreSQL descartável), `backend-migrations-ci.yml` (reaplica
todas as migrations, reverte **apenas a mais recente** e reaplica — não é um roundtrip completo
de todas as migrations) e `backend-deploy.yml` (`workflow_dispatch` contra o ambiente de
desenvolvimento; a aprovação humana antes de disparar o deploy é uma regra documentada em
`AGENTS.md`, não um `environment` de aprovação configurado no GitHub Actions).

Para desenvolvimento, use o `package.json` de cada aplicação: `npm ci`, `npm run dev`/`npm run
start:dev` e `npm run build`. Consulte [desenvolvimento local](docs/operations/local-development.md)
para comandos de teste, lint, migrations e isolamento de agentes via `git worktree`.

## Estrutura

```text
src/
  backend/                    # NestJS + TypeScript, PostgreSQL via dbmate — arquitetura ativa
  frontend/
    trevvos-web/
    trevvos-commerce/
    trevvos-admin/
    kmone-landing/
    kmone-proxy/
legacy/
  dotnet/                     # solução, código, testes e suporte históricos
docs/
specs/
scripts/
```

Os frontends existentes foram preservados. O aplicativo Android oficial do KM One permanece fora deste monorepositório.

## Marco histórico

A tag anotada `dotnet-before-deca-2026-12-02` identifica o estado anterior ao arquivamento, incluindo o trabalho local de ofertas, identidade, migrations e testes que ainda não estava versionado, a página de privacidade, a auditoria e o script de recuperação existentes.

A preparação original em `chore/archive-dotnet-deca`, baseada em `feat/kmone-offers-api`, foi reconciliada por merge com a `main` em `daa15d8` na Missão 04.1, sem reescrever o histórico publicado. O [ADR 0009](docs/decisions/0009-main-archive-reconciliation.md) registra a integração e a preservação das restrições do ADR 0008.

O workflow histórico de validação .NET está em `legacy/dotnet/.github/workflows`, onde o GitHub Actions não o executa. A raiz não contém solução .NET ou Compose ativo. A infraestrutura externa não foi alterada; consulte o [inventário histórico](docs/legacy-infrastructure-audit.md) e o [contexto Azure](docs/azure-deployment-roadmap.md).

## Documentação

- [Contrato de agentes](AGENTS.md) e [notas específicas do Claude](CLAUDE.md)
- [Decisão de arquivamento e restrição pedagógica original (histórico)](docs/decisions/0008-dotnet-archive-and-deca-boundary.md)
- [Fim da restrição DECA e operação multiagente](docs/decisions/0013-multi-agent-operation-and-deca-boundary-end.md)
- [Protocolo de transferência de missões entre agentes](docs/operations/agent-mission-handoff.md)
- [Plano de reconciliação de `main`](docs/operations/main-reconciliation-plan.md)
- [Alinhamento entre a constituição do Spec Kit e o AGENTS.md](docs/operations/spec-kit-constitution-alignment.md)
- [Integrações do Spec Kit: Codex e Claude Code](docs/operations/spec-kit-integrations.md)
- [Ambiente local isolado por missão](docs/operations/mission-environments.md)
- [Organização do repositório](docs/repository-architecture.md)
- [Histórico de migrações](docs/migration-history.md)
- [Limites dos módulos](docs/architecture/module-boundaries.md)
- [KM One Admin: limites de acesso e suporte](docs/decisions/20261231-kmone-admin.md)
- [KM One Admin: login isolado em DEV](docs/decisions/20261231-kmone-admin-login.md)
- [Desenvolvimento local](docs/operations/local-development.md)

Os documentos anteriores sobre .NET, contratos e Azure permanecem como registros históricos ou propostas, sujeitos ao contexto de sua época. Eles não autorizam implementação antecipada do novo backend.

# Arquitetura do repositório

`trevvos-platform` permanece o monorepositório da plataforma Trevvos. A organização preserva os produtos e seu histórico sem introduzir serviços adicionais.

## Organização atual

```text
src/backend/                         # somente .gitkeep; construção manual futura
src/frontend/trevvos-web/
src/frontend/kmone-landing/
src/frontend/kmone-proxy/
legacy/dotnet/src/backend/
legacy/dotnet/tests/
legacy/dotnet/scripts/
docs/
specs/
scripts/dev-frontend.sh
```

## Backend

O .NET importado de `trevvos-api`, incluindo o trabalho local posterior, está arquivado em `legacy/dotnet`. A solução, os cinco projetos e os dois projetos de testes mantêm sua estrutura relativa e seu conteúdo.

`src/backend` não contém aplicação inicializada. Toda a construção futura será realizada manualmente pelo proprietário, sob orientação do ChatGPT, utilizando o Método DECA. O [ADR 0008](decisions/0008-dotnet-archive-and-deca-boundary.md) registra o limite desta preparação.

## Frontends

- `src/frontend/trevvos-web`: portal Next.js / React / TypeScript com exportação estática em `out`, incluindo os ícones oficiais presentes na `main` em `daa15d8`.
- `src/frontend/kmone-landing`: landing React / Vite com build em `dist` e página de privacidade atualizada em 21/11/2026.
- `src/frontend/kmone-proxy`: configuração existente preservada.

Os dois sites mantêm workflows independentes de publicação em Azure Static Web Apps. A Missão 04.1 incorpora a evolução da `main` por merge, conforme o [ADR 0009](decisions/0009-main-archive-reconciliation.md).

## Automação histórica

O workflow .NET introduzido pela `main` foi preservado em `legacy/dotnet/.github/workflows/backend-dotnet10.yml`. Fora de `.github/workflows` da raiz, ele não é descoberto pelo GitHub Actions. Seus comandos e caminhos permanecem como registro histórico, sem configurar o novo backend.

A raiz não contém solução .NET, configuração de SDK ou Compose ativo. O arquivamento não altera recursos externos nem o estado de implantação anterior do backend; o [inventário de infraestrutura](legacy-infrastructure-audit.md) permanece como contexto histórico.

## Fora do monorepositório

O aplicativo Android oficial do KM One permanece fora deste repositório. Nenhuma aplicação ou infraestrutura adicional foi importada nesta preparação.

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

Os frontends foram preservados como encontrados no checkout local: portal Trevvos, landing KM One e configuração de proxy. A preparação em `chore/archive-dotnet-deca` não incorpora os commits posteriores de `main`, incluindo sua evolução do portal.

## Fora do monorepositório

O aplicativo Android oficial do KM One permanece fora deste repositório. Nenhuma aplicação ou infraestrutura adicional foi importada nesta preparação.

# Migration History

## 02/12/2026 — Missão 04.1: reconciliação com a main

A branch de arquivamento incorporou `origin/main` em `daa15d8` por merge, preservando os dois históricos publicados. O portal Next.js, os ícones oficiais, a landing KM One, sua política de privacidade de 21/11/2026 e os dois workflows Azure foram mantidos conforme a main.

O conflito de dependências em `Trevvos.Infrastructure.csproj` foi resolvido preservando o arquivo legado, incluindo Identity. Os 70 arquivos originalmente arquivados continuam idênticos aos da tag histórica. O workflow `.github/workflows/backend-dotnet10.yml` da main foi movido sem alteração para `legacy/dotnet/.github/workflows`, fora da descoberta do GitHub Actions.

A solução não rastreada da raiz possuía apenas metadados adicionais do Visual Studio 18 e um `SolutionGuid`, sem projetos ou referências exclusivos. Uma cópia integral foi verificada por SHA-256 no diretório temporário local antes da remoção da duplicata. A solução canônica continua arquivada e identificada pela tag.

O [ADR 0009](decisions/0009-main-archive-reconciliation.md) registra esta integração como continuação da preparação. `src/backend` permanece somente com `.gitkeep`, sob as restrições do ADR 0008 e de `AGENTS.md`.

## 02/12/2026 — Arquivamento .NET e preparação DECA

O trabalho local existente foi versionado antes da reorganização e identificado pela tag anotada `dotnet-before-deca-2026-12-02`. A preparação foi realizada na branch `chore/archive-dotnet-deca`, a partir de `feat/kmone-offers-api`, sem incorporar os commits posteriores de `main`.

- `src/backend` foi movido para `legacy/dotnet/src/backend`.
- `tests` foi movido para `legacy/dotnet/tests`.
- A solução, `global.json`, `Directory.Build.props`, Compose da raiz, `.env.example` e script histórico de recuperação foram movidos para `legacy/dotnet`.
- Os scripts históricos de backend e de operações combinadas foram movidos para `legacy/dotnet/scripts`; o atalho de frontend permaneceu em `scripts`.
- Código, configurações e testes arquivados mantêm seu conteúdo. Os frontends e a auditoria existente foram preservados.
- `src/backend` passou a conter somente `.gitkeep`. Nenhum novo backend foi inicializado.

Toda construção futura será manual, pelo proprietário, sob orientação do ChatGPT, utilizando o Método DECA, desde o primeiro comando de terminal até a operação em produção. Consulte o [ADR 0008](decisions/0008-dotnet-archive-and-deca-boundary.md).

## Registro original da consolidação

Data da consolidacao: 2026-08-12.

## Origens

- Backend: `https://github.com/lucastrevvos/trevvos-api`, branch `feature/m0-platform-architecture`, commit `56355dd`.
- Angular Trevvos: implementacao local existente em `C:\dev\PROJETOS\trevvos-platform\src\frontend\trevvos-web`.
- KM One Landing: `https://github.com/lucastrevvos/kmone`, branch `main`, diretorio `web/`, commit observado `c535f3e`.

## Migrado

- `trevvos-api/src/*` para `src/backend/*`.
- `trevvos-api/tests/*` para `tests/*`.
- Documentacao do backend de `trevvos-api/docs/*` para `docs/backend/*`.
- `trevvos-api/ARCHITECTURE.md` para `docs/backend/ARCHITECTURE.trevvos-api.md`.
- `trevvos-api/appsettings.example.json` para `src/backend/appsettings.example.json`.
- `trevvos-api/docker-compose.yml` para `src/backend/docker-compose.yml`.
- `kmone/web/*` para `src/frontend/kmone-landing/*`.

## Nao Migrado

- `kmone/backend`.
- `kmone/mobile`.
- `kmone/mobile-v2`.
- `motor-kmone`.

## Observacoes

O estado anterior do `trevvos-platform` foi preservado no commit `74118bc` antes da substituicao do backend. A historia do repositorio `trevvos-api` foi conectada ao monorepo por merge de historico com estrategia `ours`, sem aplicar merge automatico de arquivos.

O remoto `trevvos-web` nao retornou branches no momento da auditoria. Por isso, o Angular local foi mantido como fonte principal.

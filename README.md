# Trevvos Platform

Monorepositório dos produtos Trevvos, com frontends, documentação e histórico de engenharia preservados.

## Estado do repositório

O backend .NET foi arquivado em [`legacy/dotnet`](legacy/dotnet/README.md). O diretório `src/backend` está reservado para a construção manual da nova aplicação e contém somente `.gitkeep`, necessário para manter o diretório no Git.

**Nenhum novo backend foi inicializado.** Toda a construção, desde o primeiro comando de terminal até a operação em produção, será realizada manualmente pelo proprietário, sob orientação do ChatGPT, utilizando o Método DECA. Esta missão termina com a preparação e validação do repositório.

Não há scaffolding, manifesto de pacotes, configuração TypeScript, dependências, Dockerfile, pipeline, schema, migration ou código da nova aplicação.

## Aplicações e publicação

| Aplicação | Caminho | Tecnologia | Publicação |
| --- | --- | --- | --- |
| Trevvos Web | `src/frontend/trevvos-web` | Next.js / React / TypeScript | Azure Static Web Apps; exportação em `out` |
| KM One Landing | `src/frontend/kmone-landing` | React / Vite | Azure Static Web Apps; build em `dist` |

Os dois workflows Azure em `.github/workflows` permanecem independentes. O portal Next.js, seus ícones e a página de privacidade do KM One com atualização de 21/11/2026 correspondem à `main` reconciliada. A configuração de proxy existente foi preservada.

Para desenvolvimento, use o `package.json` de cada frontend: `npm ci`, `npm run dev` e `npm run build`. O portal também dispõe de `npm test` e `npm run typecheck`. Consulte [desenvolvimento local](docs/operations/local-development.md).

## Estrutura

```text
src/
  backend/                    # somente .gitkeep
  frontend/
    trevvos-web/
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

- [Decisão de arquivamento e restrição pedagógica](docs/decisions/0008-dotnet-archive-and-deca-boundary.md)
- [Organização do repositório](docs/repository-architecture.md)
- [Histórico de migrações](docs/migration-history.md)
- [Limites dos módulos](docs/architecture/module-boundaries.md)
- [Desenvolvimento local](docs/operations/local-development.md)

Os documentos anteriores sobre .NET, contratos e Azure permanecem como registros históricos ou propostas, sujeitos ao contexto de sua época. Eles não autorizam implementação antecipada do novo backend.

# Trevvos Platform

Monorepositório dos produtos Trevvos, com frontends, documentação e histórico de engenharia preservados.

## Estado do repositório

O backend .NET foi arquivado em [`legacy/dotnet`](legacy/dotnet/README.md). O diretório `src/backend` está reservado para a construção manual da nova aplicação e contém somente `.gitkeep`, necessário para manter o diretório no Git.

**Nenhum novo backend foi inicializado.** Toda a construção, desde o primeiro comando de terminal até a operação em produção, será realizada manualmente pelo proprietário, sob orientação do ChatGPT, utilizando o Método DECA. Esta missão termina com a preparação e validação do repositório.

Não há scaffolding, manifesto de pacotes, configuração TypeScript, dependências, Dockerfile, pipeline, schema, migration ou código da nova aplicação.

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

A preparação está na branch `chore/archive-dotnet-deca`, baseada em `feat/kmone-offers-api`. A branch `main` mantém sua evolução independente; seus commits posteriores à base local não foram incorporados nesta missão.

## Documentação

- [Decisão de arquivamento e restrição pedagógica](docs/decisions/0008-dotnet-archive-and-deca-boundary.md)
- [Organização do repositório](docs/repository-architecture.md)
- [Histórico de migrações](docs/migration-history.md)
- [Limites dos módulos](docs/architecture/module-boundaries.md)
- [Desenvolvimento local](docs/operations/local-development.md)

Os documentos anteriores sobre .NET, contratos e Azure permanecem como registros históricos ou propostas, sujeitos ao contexto de sua época. Eles não autorizam implementação antecipada do novo backend.

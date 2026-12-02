# ADR 0009 — Reconciliação da main com o arquivamento .NET

## Estado

Aceito em 02/12/2026 por instrução expressa do proprietário na Missão 04.1.

## Contexto

Após o ADR 0008, `chore/archive-dotnet-deca` em `afcec6c` estava dois commits à frente e nove atrás de `main` em `daa15d8`. A main já continha o portal Next.js, os ícones oficiais, a política de privacidade atualizada do KM One e ajustes de publicação Azure. Ela também introduzia validação automática do .NET nos caminhos anteriores ao arquivamento.

O worktree principal desta missão usa a branch de arquivamento. A main está ocupada em outro worktree, e há um terceiro worktree de publicação. Os outros dois estavam limpos na inspeção inicial.

## Decisão

1. Incorporar a main por merge, sem rebase, squash ou force push. A autorização desta missão substitui apenas a limitação da missão anterior de não incorporar ou atualizar a main, registrada no item 6 do ADR 0008.
2. Preservar integralmente os frontends e os dois workflows Azure da main em `daa15d8`, incluindo a política de privacidade do KM One atualizada em 21/11/2026 e o portal Next.js. Manter a configuração de proxy existente.
3. Preservar os 70 arquivos do arquivo .NET com os mesmos blobs da tag `dotnet-before-deca-2026-12-02`. No conflito de `Trevvos.Infrastructure.csproj`, manter a dependência Identity já presente no arquivo. Não alterar regras de autenticação ou autorização.
4. Mover o workflow `backend-dotnet10.yml` da main, sem alterar seu conteúdo, para `legacy/dotnet/.github/workflows`. Ele fica fora da descoberta do GitHub Actions e não tenta executar a solução removida da raiz.
5. Remover a solução não rastreada da raiz somente após comparar seu conteúdo e preservar uma cópia integral. As diferenças são a versão do Visual Studio e o `SolutionGuid`; projetos, GUIDs dos projetos e referências são iguais aos da solução canônica arquivada. A cópia local está em `%TEMP%/trevvos-mission-04.1-afcec6c/Trevvos.sln`, com SHA-256 `C6B4F046034BF3085D088DB16E8E22EACE443A3633CE7485798DFB753FE62428`. Esse backup temporário complementa o histórico Git e não é o arquivo canônico.
6. Manter a tag anotada, o ADR 0008 e as restrições pedagógicas de `AGENTS.md`. `src/backend` continua contendo exclusivamente `.gitkeep`. Toda construção da nova aplicação será manual pelo proprietário, sob orientação do ChatGPT, usando o Método DECA.
7. Validar a reconciliação antes de publicar e integrar. Respeitar a ocupação dos worktrees e preservar os arquivos de trabalho existentes. Não executar scripts históricos de recuperação, migrations ou operações de infraestrutura.

## Consequências

- Os históricos da main e do arquivamento passam a ser ancestrais da versão reconciliada.
- O legado .NET permanece consultável, sem solução, SDK, Compose ou workflow .NET ativos na raiz.
- Os sites conservam suas configurações de publicação. Esta missão não altera recursos Azure ou outros recursos externos.
- A documentação atual descreve a estrutura reconciliada. Documentos de operações e arquitetura .NET anteriores continuam como contexto histórico, sem autorizar inicialização do novo backend.

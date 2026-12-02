# ADR 0008 — Arquivamento do .NET e limite pedagógico DECA

## Estado

Aceito em 02/12/2026 por instrução expressa do proprietário.

## Contexto

Há uma implementação .NET e trabalho local ainda não versionado que precisam ser preservados antes da construção de uma nova aplicação. O proprietário definiu que toda essa construção será manual, sob orientação do ChatGPT, pelo Método DECA, desde o primeiro comando de terminal até a operação em produção.

## Decisão

1. Versionar o trabalho existente antes de reorganizá-lo e identificar esse estado pela tag anotada `dotnet-before-deca-2026-12-02`.
2. Arquivar a solução .NET em `legacy/dotnet`, incluindo código, testes, migrations existentes, configurações de compilação, exemplos de ambiente, Compose e scripts históricos. Manter a estrutura relativa para preservar as referências dos projetos e testes.
3. Reservar `src/backend` apenas com `.gitkeep`. Esse arquivo permite versionar o diretório e não constitui inicialização de aplicação.
4. Não criar scaffolding, `package.json`, configurações TypeScript, dependências, Dockerfiles, pipelines, schemas, migrations ou código NestJS para a nova aplicação.
5. Preservar os frontends e manter o monólito modular em um único repositório. Não alterar regras de autenticação, autorização, ledger de IA ou fundo comunitário.
6. Publicar a tag e a preparação em branch própria no GitHub. Não atualizar `main`, incorporar mudanças remotas fora do escopo nem executar deploy.
7. Validar preservação de conteúdo, referências de arquivos e testes compatíveis do legado. Não executar migrations, scripts de recuperação ou testes que dependam de banco sem um ambiente isolado.
8. Encerrar a missão após preparar, publicar e validar o repositório. Toda implementação futura será conduzida manualmente pelo proprietário.

## Consequências

- O estado anterior pode ser consultado pela tag, e o código permanece disponível no arquivo legado.
- Os comandos .NET passam a ter como diretório de trabalho `legacy/dotnet`.
- Os scripts antigos são preservados literalmente como artefatos históricos; alguns combinavam operações de backend e frontend e não são entradas atuais de desenvolvimento.
- Arquivos `.env`, credenciais e artefatos ignorados não são publicados. O `.env` local da raiz permanece no lugar e não configura uma nova aplicação.
- A preparação parte do trabalho local em `feat/kmone-offers-api`; a evolução independente de `main` permanece preservada no GitHub.
- A documentação .NET anterior permanece como contexto histórico, sem representar uma decisão de implementação para o novo backend.

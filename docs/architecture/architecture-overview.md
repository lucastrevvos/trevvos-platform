# Visao De Arquitetura

A Trevvos usa este monorepo para manter backend, frontends e documentacao de plataforma em uma unica raiz operacional.

## Backend arquivado

O backend .NET importado de `trevvos-api` está arquivado em `legacy/dotnet/src/backend`, com solução e testes em `legacy/dotnet`:

- `Trevvos.Api`: entrada HTTP e composicao web.
- `Trevvos.Application`: servicos de aplicacao e modulos iniciais.
- `Trevvos.Domain`: nucleo de dominio.
- `Trevvos.Infrastructure`: persistencia e integracoes de infraestrutura.
- `Trevvos.Worker`: worker .NET.

`src/backend` contém apenas `.gitkeep`. Toda a construção da nova aplicação será manual, pelo proprietário, sob orientação do ChatGPT, utilizando o Método DECA. Nenhuma aplicação foi inicializada nesta preparação. Consulte o [ADR 0008](../decisions/0008-dotnet-archive-and-deca-boundary.md).

## Frontends

- `src/frontend/trevvos-web`: portal publico Angular.
- `src/frontend/kmone-landing`: landing React/Vite do KM One.

## Principios

- Preservar historico e codigo existente sempre que tecnicamente seguro.
- Separar backend e frontends por diretorios claros.
- Evitar alteracoes de comportamento durante tarefas de consolidacao.
- Registrar decisoes duradouras em documentos de arquitetura.

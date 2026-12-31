# Instruções Para Claude

@AGENTS.md

O contrato compartilhado entre todos os agentes de IA deste repositório é
[`AGENTS.md`](AGENTS.md), importado acima via `@AGENTS.md` (sintaxe de import de arquivo do
Claude Code). Se o carregamento automático não ocorrer no seu ambiente, leia o arquivo
diretamente antes de prosseguir — ele cobre arquitetura, limites de módulo, estado real do
backend, operação multiagente (Issues, PRs, `git worktree`) e aprovação humana para deploy.
Este arquivo não duplica essas regras; registra apenas o que é específico desta ferramenta.

- Em caso de conflito entre este arquivo e `AGENTS.md`, `AGENTS.md` prevalece. Em caso de
  conflito entre `AGENTS.md` e a [constituição do Spec Kit](.specify/memory/constitution.md), a
  constituição prevalece.
- Antes de qualquer trabalho não trivial, confirme a branch/worktree atual — há histórico de
  checkouts aninhados neste repositório (ver `docs/operations/main-reconciliation-plan.md`).
- Ao encerrar ou pausar uma missão, siga o
  [protocolo de transferência de missões](docs/operations/agent-mission-handoff.md) e abra o
  Pull Request usando o [template padrão](.github/PULL_REQUEST_TEMPLATE.md).

# Instruções Para Agentes

Este arquivo é o contrato compartilhado entre todos os agentes de IA que trabalham neste
repositório (Claude, ChatGPT/Codex ou outros). `CLAUDE.md` e instruções equivalentes de outras
ferramentas devem referenciar este arquivo em vez de duplicar suas regras. Em caso de conflito,
a [constituição do Spec Kit](.specify/memory/constitution.md) tem precedência sobre este arquivo
(ver seção "Governança" dela); este arquivo não pode enfraquecer nem contradizer a constituição.

- Preserve o monólito modular em um único repositório.
- Não crie microserviços, Kubernetes, filas, event bus ou abstrações sem necessidade imediata.
- Não implemente funcionalidades não solicitadas. Em especial, não antecipe cadastro, login, perfis, habilidades, matching, chat, agenda, pagamentos, IA ou painel administrativo.
- Explique mudanças relevantes antes de editar arquivos e registre decisões duradouras em ADR.
- Execute testes compatíveis com a mudança e relate qualquer falha sem inventar resultado.
- Nunca insira segredos reais no repositório.
- Respeite os limites dos módulos documentados em `docs/architecture/module-boundaries.md`.
- Não altere regras de autenticação, autorização, ledger de IA ou fundo comunitário sem ADR.
- Mantenha código, nomes de classes, métodos, variáveis e commits em inglês.
- Mantenha documentação de produto em português do Brasil, salvo quando houver motivo explícito.
- Evite overengineering. Materialize projetos, pastas e abstrações apenas quando houver uso real.
- Não trate tokens de modelos de IA como tokens de autenticação.
- Não confunda créditos comunitários, créditos promocionais, infraestrutura cedida e dinheiro em caixa.
- Nunca implemente vantagem individual para doadores. Doações sustentam o fundo comunitário global.
- Não use, copie, modifique nem dependa de `lucastrevvos/portaltrevvos`.

## Estado atual do backend

- O .NET existente está arquivado em `legacy/dotnet`. Preserve esse histórico; não execute os
  scripts históricos de recuperação como continuação automática.
- O novo backend é **NestJS + TypeScript sobre PostgreSQL sem ORM**, com migrations via
  `dbmate`. É arquitetura ativa e em evolução contínua (Identity, Commerce), não um protótipo.
- A restrição pedagógica original do ADR 0008, que reservava `src/backend` apenas com
  `.gitkeep` e proibia scaffolding/NestJS, foi superada pelos fatos antes de qualquer revogação
  formal: os ADRs 0009–0012 já documentam a aplicação construída. O
  [ADR 0013](docs/decisions/0013-multi-agent-operation-and-deca-boundary-end.md) formaliza essa
  revogação. O Método DECA deixa de ser uma restrição à implementação autônoma; agentes de IA
  podem construir o backend sob as regras deste arquivo e da constituição do Spec Kit.
- `main` ainda não contém esse trabalho — ele vive em uma cadeia de branches de feature que
  nunca foi mesclada de volta. Não assuma que `main` reflete o estado real do backend. Antes de
  qualquer merge para `main`, consulte
  [docs/operations/main-reconciliation-plan.md](docs/operations/main-reconciliation-plan.md).
- Respeite as decisões operacionais já registradas nos ADRs 0009–0012 (reconciliação de `main`,
  isolamento de banco de testes, Identity V1, OAuth do Mercado Livre).

## Operação multiagente

- Missões são gerenciadas por GitHub Issues; o trabalho correspondente é entregue por Pull
  Request vinculado à issue. Não crie trabalho fora desse rastreamento para mudanças que não
  sejam triviais.
- Use `git worktree` para isolar agentes trabalhando em missões simultâneas; não compartilhe um
  único worktree/branch entre missões concorrentes. Nunca modifique a branch ou o worktree de
  outra missão em andamento sem coordenação explícita.
- Ao encerrar ou pausar uma missão, siga o
  [protocolo de transferência de missões](docs/operations/agent-mission-handoff.md) para que o
  próximo agente (humano ou IA) retome o trabalho sem recapitular o que já foi decidido.
- Abra PRs usando o [template padrão](.github/PULL_REQUEST_TEMPLATE.md), preenchendo critérios
  de aceite, testes executados, riscos e instruções de continuidade.
- Deploys em produção (`backend-deploy.yml` e equivalentes) exigem aprovação humana explícita.
  Nenhum agente deve disparar `workflow_dispatch` de deploy ou mesclar para `main` por conta
  própria.

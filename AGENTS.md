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
  formal: os ADRs 0009–0011 e o ADR 0012 na branch Commerce documentam a evolução. O
  [ADR 0013](docs/decisions/0013-multi-agent-operation-and-deca-boundary-end.md) formaliza essa
  revogação. O Método DECA deixa de ser uma restrição à implementação autônoma; agentes de IA
  podem construir o backend sob as regras deste arquivo e da constituição do Spec Kit.
- `main` e as branches de feature divergiram de forma independente a partir de um ancestral
  comum; não assuma que uma é estritamente "mais nova" que a outra nem que `main` está
  congelada. Antes de qualquer merge, verifique a divergência real com
  `git rev-list --left-right --count origin/main...<branch>` e consulte
  [docs/operations/main-reconciliation-plan.md](docs/operations/main-reconciliation-plan.md) —
  os números daquele documento já foram contestados por revisão independente uma vez; trate-os
  como ponto de partida a reverificar, não como fato assentado.
- `backend-deploy.yml` já publica com sucesso a partir de `main` (via `workflow_dispatch`) no
  ambiente de desenvolvimento (`rg-trevvos-dev` / `ca-trevvos-api-br-dev`); isso já aconteceu
  múltiplas vezes. A exigência de aprovação humana para deploy é uma **regra documentada**
  deste arquivo, não um controle técnico — o job `deploy` não declara `environment` no GitHub
  Actions, então nada impede tecnicamente um agente com permissão de disparar o workflow de
  fazê-lo sozinho. Trate a regra como vinculante por convenção até que exista um controle
  técnico equivalente. Não dispare `workflow_dispatch` de deploy sem autorização específica.
  O workflow permite também publicação de imagem (sem deploy) por dispatch de branches Flow
  explicitamente listadas no YAML. A Vercel publica previews de branches e publica produção
  automaticamente ao atualizar `main`; confira os gatilhos antes de qualquer publicação.
- Respeite os ADRs 0009–0011 e as decisões do produto em escopo. O [ADR 0012 do Commerce](https://github.com/lucastrevvos/trevvos-platform/blob/d7778f6da3b0b4b50672c3b8c0a46ee00f3891b4/docs/decisions/0012-commerce-mercado-livre-oauth.md) está na branch de feature e não implica integração na `main`.
- Para KM One Admin, leia os [limites de acesso e suporte](docs/decisions/20261231-kmone-admin.md),
  a [decisão de login isolado](docs/decisions/20261231-kmone-admin-login.md) e o
  [runbook do painel](src/frontend/trevvos-admin/README.md). Não execute ativação, alterações
  de configuração Azure, permissões ou acesso a dados reais sem autorização específica.

## Operação multiagente

- Missões são gerenciadas por GitHub Issues; o trabalho correspondente é entregue por Pull
  Request vinculado à issue. Não crie trabalho fora desse rastreamento para mudanças que não
  sejam triviais.
- Use `git worktree` para isolar agentes trabalhando em missões simultâneas; não compartilhe um
  único worktree/branch entre missões concorrentes. Nunca modifique a branch ou o worktree de
  outra missão em andamento sem coordenação explícita.
- Ao receber `retome a missão <ID>` ou `retome a Issue #N`, siga o
  [protocolo de transferência de missões](docs/operations/agent-mission-handoff.md): consulte o
  checkpoint na Issue, valide branch/worktree e autorização, e confirme o próximo passo.
- Ao pausar, transferir ou concluir, publique um checkpoint sanitizado conforme o mesmo protocolo.
  Não dependa do histórico privado de uma sessão de IA para retomar decisões.
- Aplique revisão e validações proporcionais ao risco conforme o protocolo; revisão independente
  é obrigatória para mudanças de alto risco, mas não para toda tarefa de baixo risco. A constituição,
  as aprovações humanas e os testes aplicáveis continuam vinculantes.
- Abra PRs usando o [template padrão](.github/PULL_REQUEST_TEMPLATE.md), preenchendo critérios
  de aceite, testes executados, riscos e instruções de continuidade.
- A [autonomia Git delegada pelo proprietário (ADR 0015)](docs/decisions/0015-routine-git-autonomy.md) permite fetch/pull seguro,
  branches/worktrees exclusivas, commits, push não destrutivo, abertura/atualização de PRs,
  CI e previews não produtivos previstos, sem nova autorização por operação, dentro da missão.
- Merge por PR é autorizado permanentemente após revisão proporcional ao risco, CI aplicável
  aprovado no HEAD atual, verificação da base e dos gatilhos e resolução de bloqueios. Não
  ignore proteções, checks, revisão independente exigida ou restrições específicas da missão.
- Exigem autorização humana específica: operações destrutivas (inclusive force push, exclusões
  e limpeza de recursos), deploy de produção direto ou automático por push/PR/merge, deploy
  manual ou em ambiente compartilhado (inclusive DEV), migrations compartilhadas, alterações
  de infraestrutura/permissões e ativação de integrações externas. Na configuração atual,
  merge em `main` aciona publicação produtiva da Vercel, mesmo para documentação; aguarde
  aprovação desse efeito. Se destino ou gatilho for incerto, pause antes de publicar.
- A delegação não substitui decisões humanas de arquitetura/produto, aprovações de escopo ou
  bloqueios específicos. Não contorne permissões locais ou técnicas para obter autonomia.
- `npm run db:migrate`/`db:rollback`/`db:new` chamam `dbmate` diretamente contra o
  `DATABASE_URL` configurado, sem o guard de `db:test:*` (ver [ADR 0010](docs/decisions/0010-isolated-test-database-and-postgresql-limits.md)).
  Antes de rodar qualquer um desses comandos, confirme para qual banco `DATABASE_URL` aponta
  sem ler ou ecoar o `.env`, e só execute automaticamente contra um banco descartável/isolado já
  autorizado para a missão. Nunca execute esses comandos contra um banco de desenvolvimento
  compartilhado ou de produção sem autorização humana específica para aquela execução.

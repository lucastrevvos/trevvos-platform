# ADR 0013 — Fim da restrição DECA e adoção de operação multiagente

## Estado

Aceito em 31/12/2026 por instrução expressa do proprietário, na missão TREVVOS-AGENTS-002.

## Contexto

O [ADR 0008](0008-dotnet-archive-and-deca-boundary.md) (02/12/2026) reservou `src/backend`
apenas com `.gitkeep` e proibiu scaffolding, dependências e código NestJS para o novo backend,
determinando construção exclusivamente manual pelo proprietário, sob orientação do ChatGPT,
pelo Método DECA. O [ADR 0009](0009-main-archive-reconciliation.md), no mesmo dia, reafirmou
essa restrição no item 6.

Nos dez dias seguintes, o backend foi de fato construído: bootstrap do NestJS, persistência
PostgreSQL, identidade (Google OIDC, JWT, sessões renováveis) e containerização, documentados
retroativamente pelo [ADR 0011](0011-trevvos-identity-v1.md) (12/12/2026, "registra a
implementação existente, sem modificar regras ou contratos HTTP"). O módulo Commerce seguiu o
mesmo padrão, culminando no OAuth do Mercado Livre do [ADR 0012](https://github.com/lucastrevvos/trevvos-platform/blob/d7778f6da3b0b4b50672c3b8c0a46ee00f3891b4/docs/decisions/0012-commerce-mercado-livre-oauth.md)
— cujo título é "Decisão proposta"; este ADR trata o desenho documentado ali como arquitetura
em desenvolvimento na branch Commerce (não integrado em `main`), sem presumir que o aceite de QA com o provedor real já ocorreu.
Nenhum ADR revogou formalmente a restrição dos ADRs 0008/0009 antes desta; `AGENTS.md`,
`README.md` e `docs/operations/local-development.md` continuaram descrevendo `src/backend`
como vazio até esta missão. Um diagnóstico de ambiente multiagente (TREVVOS-AGENTS-001)
identificou essa divergência entre governança documentada e código real como o principal risco
para a transição a uma operação com múltiplos agentes de IA (Claude, ChatGPT, Codex).

## Decisão

1. Revogar, a partir desta data, os itens 3 e 4 do ADR 0008 ("Reservar `src/backend` apenas com
   `.gitkeep`"; "Não criar scaffolding... para a nova aplicação"), a cláusula de execução
   exclusivamente manual do item 8 do ADR 0008 ("Toda implementação futura será conduzida
   manualmente pelo proprietário") e o item 6 do ADR 0009 ("`src/backend` continua contendo
   exclusivamente `.gitkeep`"). Esses itens já estavam superados pelos fatos documentados nos
   ADRs 0011 e 0012; este ADR apenas formaliza o que já ocorreu. O encerramento histórico da
   missão original registrado no restante do item 8 do ADR 0008 não é desfeito — apenas sua
   projeção sobre a construção futura deixa de valer.
2. Declarar **NestJS + TypeScript sobre PostgreSQL sem ORM** (migrations via `dbmate`) como
   arquitetura ativa do backend, mantendo o monólito modular do [ADR 0001](0001-modular-monolith.md)
   e os limites de módulo de `docs/architecture/module-boundaries.md`.
3. Encerrar o Método DECA como restrição à implementação autônoma. A construção, evolução e
   operação do backend podem ser conduzidas por agentes de IA, sob as regras de `AGENTS.md` e da
   [constituição do Spec Kit](../../.specify/memory/constitution.md), sem exigir condução manual
   exclusiva do proprietário nem orientação exclusiva de uma ferramenta de IA específica.
4. Adotar GitHub Issues e Pull Requests como mecanismo de gestão de missões, e `git worktree`
   como mecanismo de isolamento entre agentes trabalhando em missões simultâneas. O
   [protocolo de transferência de missões](../operations/agent-mission-handoff.md) e o
   [template de Pull Request](../../.github/PULL_REQUEST_TEMPLATE.md) operacionalizam este item.
5. Manter deploys em qualquer ambiente, diretos ou indiretos, sob aprovação humana
   explícita. Nenhum ADR, missão ou agente pode disparar deploy ou merge para `main`
   sem essa aprovação.
6. Não alterar o texto dos ADRs 0001–0012; eles permanecem como registro histórico das decisões
   e do contexto em que foram tomadas, inclusive onde hoje estão parcialmente superados por este
   ADR.
7. `main` e as branches de feature deste trabalho divergiram de forma independente a partir de
   um ancestral comum (`3cc7e3f`), não em uma relação de "main congelada, tudo em branch": em
   31/12/2026, `main` estava em `5580aad` com 9 commits exclusivos (incluindo um painel
   administrativo e registros privados do KM One), e `feat/commerce-006-oauth` tinha 3 commits
   exclusivos (OAuth do Mercado Livre e vínculo de vendedor). Este ADR não autoriza nenhum
   merge. A reconciliação é tratada separadamente no
   [plano de reconciliação de `main`](../operations/main-reconciliation-plan.md), cujos números
   devem ser reverificados a cada consulta — uma revisão independente já corrigiu uma versão
   anterior deste documento que descrevia `main` como congelada desde `7d12bf1`.

## Consequências

- `AGENTS.md`, `README.md` e `docs/operations/local-development.md` são atualizados nesta
  mesma missão para refletir este ADR, eliminando a divergência entre governança documentada e
  código real identificada no diagnóstico TREVVOS-AGENTS-001.
- ADRs futuros que alterem autenticação, autorização, ledger de IA, fundo comunitário ou limites
  de módulo continuam obrigatórios, conforme `AGENTS.md` e a constituição do Spec Kit.
- A ausência de uma amenda formal à constituição do Spec Kit reconhecendo explicitamente a
  colaboração multiagente é tratada como pendência, não como bloqueio; ver
  [alinhamento entre a constituição e o AGENTS.md](../operations/spec-kit-constitution-alignment.md).
- O risco da divergência bilateral entre `main` e branches de feature permanece até a execução do plano de
  reconciliação; este ADR não o resolve, apenas o nomeia e aponta para onde ele é tratado.

# Plano de reconciliação de `main`

Este documento é um plano. Nenhuma etapa dele foi executada na missão TREVVOS-AGENTS-002 — essa
missão apenas o registra, por restrição explícita de não realizar merge para `main`, não fazer
deploy e não executar operações destrutivas. Execução depende de aprovação humana explícita.

## Estado atual da divergência

`main` está parada em `7d12bf1` (02/12/2026, reconciliação do arquivamento .NET e boundary
DECA). A partir dali, `main` tem **0 commits exclusivos** e a linha de desenvolvimento ativa
(`feat/commerce-006-oauth` e ancestrais) tem **52 commits exclusivos** não presentes em `main`
(`git rev-list --left-right --count main...chore/agents-002-governance`), incluindo:

- Todo o backend NestJS (bootstrap, persistência PostgreSQL, Identity V1, containerização,
  ingress Azure) — ADRs 0010 e 0011.
- Ofertas coletivas, insights de mercado, consentimento v2/v3 do KM One.
- Todo o módulo Commerce (TC-001 a TC-006: organizações, membership, catálogo, estoque,
  dashboard web, canais e OAuth do Mercado Livre) — ADR 0012.
- Ajustes de CI de backend/migrations e isolamento de banco de testes — ADR 0010.

## Por que isso importa para deploy e migrations

- `backend-deploy.yml` só roda por `workflow_dispatch` e seu job `validate` exige
  `github.ref == 'refs/heads/main'`. Hoje, disparar esse workflow contra `main` falharia já em
  `npm ci`, porque `main` não tem `src/backend/package.json`. Nenhum deploy real de backend é
  possível antes da reconciliação.
- `backend-migrations-ci.yml` só dispara em push/PR para `main` tocando `src/backend/migrations/**`.
  Hoje ele nunca roda, porque `main` não tem esse diretório. Na primeira reconciliação, ele
  passará a rodar de verdade e deve ser tratado como gate obrigatório antes do merge, não como
  formalidade — ele faz roundtrip real de todas as migrations (`migrate` → `rollback` →
  `migrate`) contra PostgreSQL descartável.
- `backend-ci.yml` já roda em `push`/`pull_request` para `feat/**` e `main`, então a validação
  de lint/typecheck/teste/build/`npm audit` e a integração com PostgreSQL já são exercitadas
  continuamente na branch atual — a reconciliação não introduz um gate novo nesse ponto, apenas
  o estende para rodar também a partir de `main`.
- Segredos de produção (`ML_CLIENT_ID`, `ML_CLIENT_SECRET`, `ML_KEY_HEX`, segredo do JWT,
  `DATABASE_URL` de produção, credenciais Azure OIDC) precisam existir no cofre do ambiente de
  produção antes do primeiro deploy real — isso é anterior e independente da reconciliation de
  `main`, mas deve ser verificado antes de qualquer `workflow_dispatch` de deploy.
- ADR 0010 exige configurar manualmente os limites de timeout (`statement_timeout`,
  `lock_timeout`, `idle_in_transaction_session_timeout`) no banco de produção antes do primeiro
  deployment — isso bloqueia deploy, não apenas merge.

## Abordagem proposta (para aprovação humana)

1. **Não reconciliar tudo de uma vez.** Os 52 commits cobrem múltiplos épicos (backend
   foundation, Identity V1, ofertas coletivas, insights, Commerce TC-001–006). Avaliar se a
   reconciliação deve ser um único PR grande de `feat/commerce-006-oauth` → `main`, ou uma série
   de PRs menores por épico, replicando a cadeia de branches já existente. PRs menores reduzem
   risco de revisão, mas exigem decidir a ordem de integração.
2. **Revisão humana do diff completo antes de abrir o PR**, com atenção a: mudanças de
   autenticação/autorização (exigem ADR, já cobertas por 0011/0012), mudanças de schema
   (`src/backend/migrations/**`) e qualquer divergência entre o que os ADRs descrevem e o que o
   código faz.
3. **Confirmar que `backend-migrations-ci.yml` passa** contra o diff completo antes do merge —
   hoje ele nunca rodou para este conjunto de migrations em conjunto; rodar isoladamente por
   branch não garante que o roundtrip completo (da primeira à última migration) seja limpo.
4. **Verificar o cofre de produção** (Azure) para todas as variáveis exigidas por
   `backend-deploy.yml` (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`) e pelas
   envs de aplicação (`ML_*`, segredo do JWT, `DATABASE_URL`) — nenhuma delas foi inspecionada
   nesta missão, por restrição de não acessar segredos.
5. **Aplicar os limites de timeout do ADR 0010 no banco de produção** antes de qualquer
   `workflow_dispatch` de `backend-deploy.yml`, e validar com a consulta SQL documentada nesse
   ADR.
6. **Aprovação humana explícita para o merge em si e para o primeiro deploy.** Nenhum agente
   deve executar as etapas 1–5 como autorização implícita para mesclar ou implantar.
7. **Após o merge**, atualizar `AGENTS.md`/`README.md` se necessário (eles já descrevem o estado
   pós-reconciliação nesta missão, então o trabalho remanescente deve ser apenas confirmar que
   nada mudou entre esta missão e a execução real do merge) e comunicar o novo estado de `main`
   via Issue/PR, conforme o
   [protocolo de transferência de missões](agent-mission-handoff.md).

## Pendências explícitas

- Confirmar com o proprietário se a reconciliação será um PR único ou uma série por épico.
- Confirmar o estado real do cofre de produção Azure (fora do escopo de leitura desta missão).
- Confirmar se o remote `trevvos-api` (ver
  [alinhamento com a constituição](spec-kit-constitution-alignment.md), item 4) tem relação com
  este plano antes de prosseguir — se houver intenção de mover o backend para esse repositório,
  a reconciliação de `main` neste monorepo pode ser afetada ou redundante.

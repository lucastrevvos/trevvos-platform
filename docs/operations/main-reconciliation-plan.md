# Plano de reconciliação de `main`

Este documento é um plano. Nenhuma etapa dele foi executada na missão TREVVOS-AGENTS-002 — essa
missão apenas o registra, por restrição explícita de não realizar merge para `main`, não fazer
deploy e não executar operações destrutivas. As restrições dessa missão são históricas.
Para operações Git futuras, vale a autonomia delimitada pelo [ADR 0015](../decisions/0015-routine-git-autonomy.md);
a estratégia arquitetural de reconciliação e a publicação produtiva continuam sujeitas a
aprovação específica.

> **Correção pós-revisão:** a versão anterior deste documento descrevia `main` como congelada em
> `7d12bf1` com 0 commits exclusivos e a linha de feature com 52 commits exclusivos. Uma revisão
> independente do PR #42 (31/12/2026) verificou diretamente no GitHub que isso estava incorreto:
> `main` já havia avançado para `5580aad` (merge do PR #40, KM One Admin) com commits próprios
> não presentes nas branches de feature. A seção abaixo foi reescrita com os números
> reverificados naquele momento. **Esses números mudam a cada push para `main` ou para a branch
> de feature — reconfira com os comandos abaixo antes de agir, não cite este documento de
> memória.**

> **Atualização da TC-007 (Issue #65):** os três commits de `feat/commerce-006-oauth` foram
> integrados por merge a partir da `main` em `947b8be`. O texto abaixo é histórico.

## Como reverificar a divergência

```text
git fetch origin
git rev-list --left-right --count origin/main...origin/<branch-de-feature>
git merge-base origin/main origin/<branch-de-feature>
git log origin/<branch-de-feature>..origin/main --oneline   # commits só em main
git log origin/main..origin/<branch-de-feature> --oneline   # commits só na feature
gh run list --repo lucastrevvos/trevvos-platform --branch main --limit 10 --json name,status,conclusion,headSha
```

A última linha confirma o que de fato rodou (e com qual resultado) no SHA atual de `main` —
não presuma o comportamento de CI/CD a partir do YAML sozinho; o workflow pode já ter sido
executado com outro código-fonte.

## Estado verificado em 31/12/2026

Ancestral comum (`merge-base`) entre `main` e `feat/commerce-006-oauth`: `3cc7e3f`.

- `main` estava em `5580aad` (merge do PR #40 "KM One Admin"), com **9 commits exclusivos**
  desde `3cc7e3f`: painel administrativo do KM One, ingestão de registros privados com proteção
  contra replay, e os PRs #37–#40 que os introduziram. `main` já contém `src/backend` completo
  (NestJS, PostgreSQL, migrations, workflows de backend) — não é uma branch "sem backend".
- `feat/commerce-006-oauth` tinha **3 commits exclusivos** desde o mesmo ancestral: vínculo de
  vendedor Mercado Livre via OAuth PKCE e a UI de conexão no dashboard do proprietário.
- `chore/agents-002-governance` (esta missão) tinha 9 commits exclusivos de `main`: os 3 de
  `feat/commerce-006-oauth` mais os 6 desta missão de governança.
- Ou seja: **não existe uma relação "main atrás, feature na frente"**. As duas branches
  divergiram de forma independente a partir de `3cc7e3f`, cada uma com trabalho real e exclusivo
  que a outra não tem. Reconciliar significa integrar os dois lados, não simplesmente avançar
  `main` até a ponta de uma branch de feature.

### Atualização da integração documental

Em 31/12/2026, a segunda revisão confirmou `main` em `c2a0c43` (PR #43, login Google isolado
em DEV), 12 commits exclusivos de `main` e 3 da branch Commerce. A governança é integrada
separadamente por PR baseado na `main`, sem transportar os commits funcionais de Commerce.
A consulta da Vercel confirmou que a publicação do SHA `c2a0c43` de `main` teve alvo `production`;
portanto, não realizar merge sem autorização explícita para eventual publicação automática
produtiva. Nenhum deploy manual ou alteração de infraestrutura é necessário para a governança.

## O que já roda de verdade contra `main` (evidência de execução, não só leitura do YAML)

A consulta `gh run list --branch main` em 31/12/2026 mostrou, no SHA `5580aad` e em commits
anteriores de `main` (`c8f6949`, `eaa3bb1`): `Backend CI`, `Backend Migration CI`, `KM One Admin
CI` e **`Backend Deploy`**, todos com conclusão `success`. Ou seja:

- O backend já é buildado, testado e migrado a partir de `main` rotineiramente.
- **O deploy para o ambiente de desenvolvimento (`rg-trevvos-dev` / `ca-trevvos-api-br-dev`) já
  aconteceu múltiplas vezes com sucesso.** Não há nenhum bloqueio técnico a um novo
  `workflow_dispatch` de `backend-deploy.yml` hoje — a exigência de aprovação humana antes de
  disparar esse workflow é uma regra documentada em `AGENTS.md`, não um `environment` de
  aprovação configurado no job `deploy` do GitHub Actions.
- `backend-migrations-ci.yml` aplica todas as migrations pendentes, **reverte apenas a mais
  recente**, e reaplica — não é um roundtrip de todas as migrations desde a primeira. Passar
  nesse gate não comprova que uma reversão completa da cadeia de migrations funcionaria.
- Publicar uma branch ou abrir/atualizar um PR neste repositório já dispara um preview da
  Vercel (confirmado pelo comentário automático do bot `vercel` no próprio PR #42). Isso não é
  deploy de produção, mas é publicação automática de conteúdo a partir do push — deve ser
  levado em conta antes de qualquer push, não só antes de merge/deploy explícito.

## Por que isso muda a abordagem

- Não se trata de "aplicar 52 commits represados"; trata-se de integrar dois conjuntos de
  mudanças exclusivas e reais (9 commits em `main`, 3 em `feat/commerce-006-oauth`), preservando
  ambos. Uma reconciliação ingênua que apenas avance `main` para a ponta de uma branch de
  feature perderia o trabalho exclusivo da outra.
- O deploy de backend já é uma realidade operacional no ambiente de desenvolvimento a partir de
  `main`; o risco a tratar não é "nenhum deploy é possível", e sim "deploy já acontece sem gate
  técnico de aprovação, apenas por convenção documentada".
- Segredos e configuração do ambiente de desenvolvimento (`rg-trevvos-dev`) já existem e
  funcionam, dado que os runs de `Backend Deploy` tiveram sucesso. Não foi verificado nesta
  missão (por restrição de não acessar segredos) se existe um ambiente de **produção** distinto,
  nem sua configuração — não presumir que dev e produção são o mesmo recurso, nem o oposto.
- ADR 0010 exige evidência de timeouts efetivos no banco de cada ambiente antes do respectivo
  deployment; isso permanece válido e não foi verificado para o ambiente atual de
  `rg-trevvos-dev` nesta missão.

## Abordagem proposta (estratégia sujeita a aprovação humana)

1. **Mapear precisamente os commits exclusivos de cada lado** com os comandos da seção acima,
   imediatamente antes de qualquer ação — não reaproveitar os números deste documento sem
   reconferir.
2. **Decidir uma estratégia de integração coordenada**, não uma reconciliação unilateral: por
   exemplo, PR de `main` → `feat/commerce-006-oauth` (ou vice-versa) revisado por humano, ou
   duas branches menores por épico. A decisão de qual lado "recebe" o quê é de produto/arquitetura,
   não técnica, e cabe ao proprietário.
3. **Revisar o diff completo da integração proposta**, com atenção a mudanças de
   autenticação/autorização (ADRs 0011/0012), mudanças de schema (`src/backend/migrations/**`
   de ambos os lados) e qualquer divergência entre ADRs e código.
4. **Confirmar `backend-migrations-ci.yml` contra o conjunto final de migrations integrado**,
   sabendo que ele testa apenas a reversão da migration mais recente, não a cadeia completa.
5. **Antes de qualquer novo `workflow_dispatch` de `backend-deploy.yml`**, confirmar que ele
   continua restrito ao ambiente de desenvolvimento, ou levantar explicitamente se existe (ou é
   necessário criar) um ambiente de produção separado, com gate técnico (`environment` com
   revisores obrigatórios no GitHub) em vez de depender só de convenção documentada.
6. **Aplicar o ADR 0015**: a autonomia Git cobre a integração rotineira conforme estratégia
   aprovada, após revisão e CI. Deploy produtivo direto/indireto, deploy manual ou compartilhado
   e demais efeitos sensíveis continuam sujeitos à autorização específica; o merge em `main`
   atualmente publica produção na Vercel.
7. **Depois da integração**, reverificar se `AGENTS.md`/`README.md` ainda descrevem o estado
   real (eles podem já estar desatualizados pelo tempo que passar entre esta missão e a
   execução) e comunicar o novo estado via Issue/PR, conforme o
   [protocolo de transferência de missões](agent-mission-handoff.md).

## Pendências explícitas

- Confirmar com o proprietário a estratégia de integração (qual lado recebe o quê, ou PRs
  menores por épico).
- Confirmar se existe ambiente de produção distinto do `rg-trevvos-dev` observado, e sua
  configuração de segredos/timeouts — não verificado nesta missão.
- Avaliar adicionar um `environment` com aprovação obrigatória ao job `deploy` de
  `backend-deploy.yml` como controle técnico, já que hoje a aprovação humana é apenas uma regra
  documentada.
- Confirmar se o remote `trevvos-api` (ver
  [alinhamento com a constituição](spec-kit-constitution-alignment.md), item 4) tem relação com
  este plano antes de prosseguir.

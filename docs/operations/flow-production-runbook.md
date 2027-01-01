# Trevvos Flow: runbook de produção (FLOW-005)

**Etapas 1 a 4 executadas em 01/01/2027**, com a IA desligada; evidências na issue #57. Cada etapa marcada com 🔒 exige autorização explícita de Lucas para
aquela execução. Estado verificado em 01/01/2027; reconfirme antes de agir.

## Estado atual

| Item | Produção |
| --- | --- |
| API | `ca-trevvos-api-br-prod` / `rg-trevvos-prod`, revisão `--0000003`, `minReplicas 0`, `maxReplicas 1` |
| Imagem (rollback) | `ghcr.io/lucastrevvos/trevvos-api@sha256:6e005433b6e15c78211376225f840409b70b073c47dde3c3d7b050bc0bb3d8de` |
| Flow | ausente (404). Faltam `FLOW_PUBLIC_ORIGIN`, `AI_*` e o secret da OpenAI |
| Banco | PostgreSQL 18. API usa `trevvos_prod_app`, restrito; o dono das tabelas é `trevvos_prod_owner`. Flow e Commerce ausentes |
| Domínio do Flow | `flow.trevvos.com.br`, CNAME para o Container App de produção (01/01/2027, autorizado por Lucas). `api.trevvos.com.br` continua no servidor antigo |
| EAS production | sem `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; API = `https://api.trevvos.com.br` |

## Decisões do proprietário

1. ~~Domínio da API~~: decidido, `flow.trevvos.com.br`. Fica gravado no app, nos convites e na Play.
2. **Cold start.** Com `minReplicas 0`, a primeira requisição em dev levou cerca de 43 s.
   `minReplicas 1` evita isso, com custo mensal.
3. **Retenção.** Aprovar os prazos propostos no
   [plano de exclusão](../decisions/20270101-trevvos-account-deletion-plan.md) e o encerramento de
   organizações no Commerce.
4. **Textos.** Aprovar a política (`/flow/privacy`) e confirmar que `contato@trevvos.com.br` recebe.

## Ordem de execução

### 1. Merge 🔒

Ordem: #48, #50, #52, #54, #56, FLOW-006. Retargetar cada PR para `main` após o anterior. Merge em
`main` dispara CI e publicação da Vercel. Não altera `src/frontend`.

### 2. Dev 🔒

`20270101150000` já está na dev. Falta `20270101190000`, que deve rodar **antes** da imagem da
FLOW-006. O Backend Deploy a partir de `main` publica a imagem e atualiza a dev. Depois, testar IA,
limite e as duas exclusões, com contas descartáveis.
Anotar o digest da imagem: é o mesmo que vai para produção.

### 3. Banco de produção 🔒

**Ordem obrigatória.** Aplicar só as migrations impede novos logins de todos os produtos, inclusive do
KM One: o gatilho da exclusão precisa de uma permissão que `trevvos_prod_app` não tem. Reproduzido e
corrigido em réplica com PostgreSQL 18, os mesmos papéis e as imagens atual e nova.

Tudo com `trevvos_prod_owner`, conexão direta (sem `-pooler`) e sem exibir a URL:

1. Conferir o host e o banco (`trevvos_prod`).
2. `pg_dump` com a imagem `postgres:18` (a 17 recusa o servidor). Restaurar em PostgreSQL 18
   descartável, comparar contagens e ensaiar os passos 3 a 6 na cópia. Contém dados pessoais.
   Fora do Neon, gerar o SQL com `pg_restore -f -` e retirar as linhas `SET (pg_attver=...)`, atributo
   interno do Neon; `--exit-on-error` direto falha.
3. `dbmate status`. Esperadas 8 pendentes: `20261216141500`, `20261216145000`, `20261216151000`,
   `20261216152500` (Commerce) e `20270101050000`, `20270101053000`, `20270101150000`,
   `20270101190000`. Parar se forem outras.
4. Executar `flow-production-grants-1-before.sql` em uma transação.
5. `dbmate migrate` **sem** `DBMATE_STRICT`: as do Commerce são anteriores à última aplicada.
6. Executar `flow-production-grants-2-after.sql` em uma transação. Conferir um login do KM One.

O Commerce entra vazio e sem permissão de escrita, portanto continua indisponível. As tabelas existem
porque a exclusão da conta consulta as organizações.

### 4. API de produção 🔒

Usar chave OpenAI exclusiva de produção: projeto próprio, em Limits definir US$ 25 por mês e ligar
**Enforce a hard limit** (sem isso o limite só avisa). Cadastrar o secret pelo
portal para não gravá-lo no histórico do terminal: nome `openai-api-key`. Depois:

```
az containerapp update -g rg-trevvos-prod -n ca-trevvos-api-br-prod --image ghcr.io/lucastrevvos/trevvos-api@sha256:<DIGEST> --set-env-vars FLOW_PUBLIC_ORIGIN=https://flow.trevvos.com.br AI_SUGGESTIONS_ENABLED=true AI_SUGGESTIONS_MODEL=gpt-4o-mini AI_SUGGESTIONS_DAILY_USER_LIMIT=20 AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT=500 OPENAI_API_KEY=secretref:openai-api-key
```

Smoke: `/health` 200; `/flow/privacy` 200; `/flow/account-deletion` 200; `/v1/todo/shared-lists` e
`/ai/suggestions/list-items` sem login 401; login e sincronização do KM One e `admin.trevvos.com.br`.

Rollback (mantém o schema; não rodar `dbmate rollback`):

```
az containerapp update -g rg-trevvos-prod -n ca-trevvos-api-br-prod --image ghcr.io/lucastrevvos/trevvos-api@sha256:6e005433b6e15c78211376225f840409b70b073c47dde3c3d7b050bc0bb3d8de
```

Para desligar só a IA: `--set-env-vars AI_SUGGESTIONS_ENABLED=false`.

### 5. Play Signing e Google OAuth (proprietário)

Dev e produção usam o mesmo client Web `81956529801-mjou9…`.

1. a 3. **Concluídos em 01/01/2027** (registro na issue #57). SHA-1 da Play:
   `76:AE:EF:62:2F:F1:E3:3B:BB:E8:23:26:84:95:6B:34:21:99:52:97`, client **Trevvos Flow Android
   Production**. O SHA-1 do EAS continua no client de desenvolvimento.
4. Em **Clientes**, client Web: adicionar a origem JavaScript `https://flow.trevvos.com.br`, sem barra final.
   Manter as existentes.
5. **Público-alvo**: conferido, In production / External.
6. Em **Branding**: conferir nome, e-mail de suporte e link da política.

O login com a assinatura da loja só se confirma no teste interno da Play.

### 6. Build definitiva 🔒

Definir no ambiente `production` do EAS:

```
eas env:set production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value 81956529801-mjou9nvlt3c0p8qokq6m4vr400kjjc60.apps.googleusercontent.com --visibility plaintext
```

Conferir `EXPO_PUBLIC_API_URL=https://flow.trevvos.com.br`. Depois:

```
eas build --platform android --profile production
```

O app passa a 3.1.0 e o EAS incrementa o `versionCode` (último: 21). Não usar `--auto-submit`.
A build para sozinha se a configuração estiver incompleta (`scripts/check-release-env.cjs`).

### 7. Google Play 🔒

- Teste interno primeiro: é a única forma de validar o login com a assinatura da loja.
- Política: `https://flow.trevvos.com.br/flow/privacy`. Exclusão: `https://flow.trevvos.com.br/flow/account-deletion`.
- Segurança dos dados: nome, e-mail, ID do usuário, conteúdo criado pelo usuário (listas) e
  interações (uso da IA). Coletados, criptografados em trânsito, exclusão disponível. Avaliar no
  formulário se Azure, Neon e OpenAI se enquadram como prestadores de serviço.
- Acesso ao app: conta Google de teste para o revisor.
- A versão antiga, sem login, não acessa a API nova. Planejar a atualização dos usuários.

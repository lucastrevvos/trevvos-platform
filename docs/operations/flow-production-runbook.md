# Trevvos Flow: runbook de produção (FLOW-005)

**Nada aqui foi executado.** Cada etapa marcada com 🔒 exige autorização explícita de Lucas para
aquela execução. Estado verificado em 01/01/2027; reconfirme antes de agir.

## Estado atual

| Item | Produção |
| --- | --- |
| API | `ca-trevvos-api-br-prod` / `rg-trevvos-prod`, revisão `--0000003`, `minReplicas 0`, `maxReplicas 1` |
| Imagem (rollback) | `ghcr.io/lucastrevvos/trevvos-api@sha256:6e005433b6e15c78211376225f840409b70b073c47dde3c3d7b050bc0bb3d8de` |
| Flow | ausente (404). Faltam `FLOW_PUBLIC_ORIGIN`, `AI_*` e o secret da OpenAI |
| Banco | não consultado. Esperadas 17 migrations aplicadas e 3 pendentes |
| `api.trevvos.com.br` | aponta para `179.197.64.59` (fora da Azure), TLS inválido. Sem hostname no Container App |
| EAS production | sem `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; API = `https://api.trevvos.com.br` |

## Decisões do proprietário

1. **Domínio da API.** Recomendado: `api.trevvos.com.br` no Container App de produção. O endereço
   fica gravado no app, nos convites e na Play. Ver [plano](api-domain-migration-plan.md).
2. **Cold start.** Com `minReplicas 0`, a primeira requisição em dev levou cerca de 43 s.
   `minReplicas 1` evita isso, com custo mensal.
3. **Identidade central.** Excluir a conta Flow não apaga nome, e-mail e identificador Google em
   `identity.*`. A política informa isso e oferece pedido por e-mail, com atendimento manual.
   Recomendado concluir a [exclusão completa](../decisions/20270101-trevvos-account-deletion-plan.md)
   antes do lançamento público.
4. **Textos.** Aprovar a política (`/flow/privacy`) e confirmar que `contato@trevvos.com.br` recebe.

## Ordem de execução

### 1. Merge 🔒

Ordem: #48, #50, #52, #54, FLOW-005. Retargetar cada PR para `main` após o anterior. Merge em
`main` dispara CI e publicação da Vercel. Não altera `src/frontend`.

### 2. Dev 🔒

O Backend Deploy a partir de `main` publica a imagem **e atualiza a dev**. Antes dele, aplicar
`20270101150000_flow_ai_usage.sql` no banco dev e trocar lá `AI_SUGGESTIONS_MODEL` para
`gpt-6-luna` junto com a imagem. **Prazo: 14/01/2027**, quando o `gpt-4o-mini` é desligado e a IA da
dev para. Depois, testar IA, limite e exclusão.
Anotar o digest da imagem: é o mesmo que vai para produção.

### 3. Banco de produção 🔒

1. Conferir o host de destino sem exibir a URL.
2. Fazer `pg_dump` e **restaurar** em Postgres descartável. O arquivo contém dados pessoais.
3. Em `src/backend`, com `DATABASE_URL` de produção só na sessão do operador:

   ```
   npx --no-install dbmate --env DATABASE_URL --env-file NUL status
   ```

   Parar se as pendentes não forem exatamente `20270101050000`, `20270101053000` e
   `20270101150000`, ou se o schema `trevvos_todo` já existir.
4. Trocar `status` por `migrate` e repetir `status`.
5. Se a API usar um usuário de banco diferente do que rodou a migration, conceder a ele acesso ao
   schema `trevvos_todo`. Sem isso o Flow responde 500.

### 4. API de produção 🔒

Usar chave OpenAI exclusiva de produção: projeto próprio, em Limits definir US$ 15 por mês e ligar
**Enforce a hard limit** (sem isso o limite só avisa). Cadastrar o secret pelo
portal para não gravá-lo no histórico do terminal: nome `openai-api-key`. Depois:

```
az containerapp update -g rg-trevvos-prod -n ca-trevvos-api-br-prod --image ghcr.io/lucastrevvos/trevvos-api@sha256:<DIGEST> --set-env-vars FLOW_PUBLIC_ORIGIN=https://<DOMINIO> AI_SUGGESTIONS_ENABLED=true AI_SUGGESTIONS_MODEL=gpt-6-luna AI_SUGGESTIONS_DAILY_USER_LIMIT=20 AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT=500 OPENAI_API_KEY=secretref:openai-api-key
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

1. Play Console, app Trevvos Flow, página **Assinatura de apps do Google Play** (o menu muda; buscar
   "assinatura"). Copiar o SHA-1 de **Chave de assinatura do app**, não o da chave de upload. Se
   houver mais de uma chave de assinatura, copiar todas.
2. Comparar com o SHA-1 do EAS: `82:7D:37:C1:61:92:73:44:AA:D3:EE:FA:1F:CD:50:2C:EF:F0:81:69`.
   Igual: nada a cadastrar. Diferente: seguir.
3. Google Cloud, projeto `Trevvos Identity Dev`, **Clientes**, criar client **Android**: pacote
   `com.lucasamaral.todolistrevvos` e o SHA-1 da Play. Um client por SHA-1. Manter o atual.
4. Em **Clientes**, client Web: adicionar a origem JavaScript `https://<DOMINIO>`, sem barra final.
   Manter as existentes.
5. Em **Público-alvo**: o status deve ser **Em produção**. Se estiver em teste, publicar. O app usa
   só nome, e-mail e identificação.
6. Em **Branding**: conferir nome, e-mail de suporte e link da política.

Sem o passo 3, o login falha só para quem instala pela loja.

### 6. Build definitiva 🔒

Definir no ambiente `production` do EAS:

```
eas env:set production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value 81956529801-mjou9nvlt3c0p8qokq6m4vr400kjjc60.apps.googleusercontent.com --visibility plaintext
```

Conferir `EXPO_PUBLIC_API_URL=https://<DOMINIO>`. Depois:

```
eas build --platform android --profile production
```

O app passa a 3.1.0 e o EAS incrementa o `versionCode` (último: 21). Não usar `--auto-submit`.
A build para sozinha se a configuração estiver incompleta (`scripts/check-release-env.cjs`).

### 7. Google Play 🔒

- Teste interno primeiro: é a única forma de validar o login com a assinatura da loja.
- Política: `https://<DOMINIO>/flow/privacy`. Exclusão: `https://<DOMINIO>/flow/account-deletion`.
- Segurança dos dados: nome, e-mail, ID do usuário, conteúdo criado pelo usuário (listas) e
  interações (uso da IA). Coletados, criptografados em trânsito, exclusão disponível. Avaliar no
  formulário se Azure, Neon e OpenAI se enquadram como prestadores de serviço.
- Acesso ao app: conta Google de teste para o revisor.
- A versão antiga, sem login, não acessa a API nova. Planejar a atualização dos usuários.

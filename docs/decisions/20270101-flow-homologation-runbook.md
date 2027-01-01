# FLOW-003 — Plano de homologação (não executado)
Issue #51, dependências #47/#48 e #49/#50. A publicação exige aprovação humana, inclusive desenvolvimento. Não disparar workflows de deploy nem aplicar migrations a DB real por conta própria.

## Configuração OAuth e EAS
1. Confirmar no Google Cloud existente da Trevvos o client Web de Identity correspondente a GOOGLE_CLIENT_ID. Não criar/substituir client compartilhado sem aprovação; não expor secret.
2. Adicionar origem JavaScript **HTTPS exata** do host de homologação do backend (sem path) ao client Web, necessária para /flow/account-deletion. Depois adicionar origem de produção somente com aprovação. Validar domínio/autorização de consentimento Google.
3. Cadastrar client OAuth Android package com.lucasamaral.todolistrevvos + SHA-1 de cada assinatura real que será usada (debug/dev, EAS internal, Play App Signing). Confirmar fingerprint na credencial EAS/Google Play, não gerar chave de produção nova. Audience de ID token permanece Web client.
4. EAS environment preview: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = ID público Web; EXPO_PUBLIC_API_URL = host HTTPS de homologação confirmado; EXPO_PUBLIC_AI_SUGGESTIONS_ENABLED=true apenas se servidor estiver configurado; EXPO_PUBLIC_AI_SUGGESTIONS_ENDPOINT=/ai/suggestions/list-items. Se habilitar alias EXPO_PUBLIC_TODO_API_URL, usar mesmo host. O secret OpenAI e JWT permanecem exclusivamente no servidor. Não configurar produção agora.
5. Backend: confirmar URL, DB e capacidade do ambiente dev Azure conforme AGENTS.md; obter aprovação explícita para deploy e migration, verificar divergência de main e branches antes de reconciliar. Não aplicar migration em banco existente sem verificar schemas/backup; não substituir URLs de produção. Testar /health, challenge, endpoints Flow e página web. Validar custos IA e limite.
6. Após aprovação e configuração: EAS build --platform android --profile preview no branch aprovado; sem --auto-submit. Testar duas contas Google, cache, token, logout, convite, toggle concorrente, IA, exclusão mobile e web, 410 em outro aparelho, nova autenticação vazia. Expo Go não suporta módulo nativo. Não usar prebuild --clean.
7. Lançamento: Play Console App Access, Data Safety, política e URL HTTPS /flow/account-deletion válida; verificar requisitos Google Play de exclusão, assinatura da loja, preservar app ID/slug, aprovar rollout coordenado. O app antigo guest-only não consegue usar a API autenticada. Nenhum step de produção sem aprovação distinta.

Links oficiais:
- https://developers.google.com/identity/gsi/web/reference/js-reference
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://docs.expo.dev/eas/environment-variables/

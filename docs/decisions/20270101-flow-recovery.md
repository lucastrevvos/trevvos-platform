# FLOW-001 — Recuperação do Trevvos Flow no monólito atual

Status: proposto para revisão (Issue #47). Escopo autorizado pelo proprietário em conversa: migrar backend, conservar colaboração sem login, acrescentar Google; não há usuários ativos informados. Não executar deploy, migração real ou apagar dados sem autorização específica.

## Decisão

Módulo Flow dentro do NestJS existente, usando DatabaseService/pg e dbmate, sem ORM, serviço adicional, nem dependência do legado. O contrato observado no mobile permanece em /v1/todo e /ai/suggestions/list-items. O schema trevvos_todo preserva nomes e tipos para permitir importação seletiva após conferência. A migration falha se o schema já existir; rollback apenas vazio, sem CASCADE. Usar uma base nova descartável para testes, nunca o banco compartilhado. Arquivos existentes de outros módulos e identidade não são modificados.

Autorização de convidados mantém X-Guest-Id (credencial privada), por compatibilidade. Identificadores de atualização não são devolvidos. Bearer válido do Identity tem precedência e resolve uma identidade Flow aleatória, persistida por usuário; credencial inválida não cai para guest. O identificador interno de conta não é devolvido nem aceito como credencial legada. Sem mesclar convidados antigos automaticamente: posse de UUID legado não comprova conta Google e o estado antigo pode ter exposto esses IDs. Login e logout não podem apagar listas locais; sincronização de dados de convidados com uma conta exige futura decisão de produto e canal seguro. Login Android ainda precisa integração nativa Credential Manager com nonce de /identity/auth/challenge, client OAuth Android, audience web do Identity, SHA de assinatura e storage seguro para sessões. Não adicionar SDK não validado ou reduzir exigências de nonce. Revisar política de privacidade e exclusão de conta antes de publicar login.

CRUD transacional bloqueia a lista para serializar mutações e uso de convites. PATCH define isDone explicitamente e aceita version opcional com 409 para clientes novos; clientes antigos continuam funcionando. O endpoint AI preserva payload e resposta, limita entrada, deduplica, possui timeout e rate limit por IP em memória por processo; limites globais/custos no gateway e teste real OpenAI são pendências. Segredos apenas no ambiente servidor, IA desabilitada por padrão.

## Operação
1. Confirmar projeto/database Neon antigo e destino; inventariar schema, obter backup protegido e registrar contagens (guests, lists, list_members, todo_items, invites). Proprietário informou ausência de usuários, não implica ausência de dados. Se o destino já tiver schema, parar e revisar baseline; não usar reset.
2. Em ambiente isolado aplicar migrations, testar API com credenciais fictícias, conferir CI e teste E2E. Se importar dados, preservar UUID, roles, timestamps UTC, versões, tokens e relacionamentos; validar integridade e contagens antes do cutover.
3. Com aprovação, configurar Azure e secrets incluindo AI_SUGGESTIONS_ENABLED, OPENAI_API_KEY, AI_SUGGESTIONS_MODEL, confirmar domínio api.trevvos.com.br e rotas. Testar duas identidades e Google real.
4. Configurar EAS production EXPO_PUBLIC_TODO_API_URL e alias legado EXPO_PUBLIC_API_URL para o domínio válido, preservar package/bundle/slug/scheme; build preview primeiro. O APK publicado com Render hardcoded pode precisar atualização obrigatória na Play Store.
5. Não rodar deploy automaticamente. Se necessário reverter imagem e conservar schema/dados.

## Evidências
Em 31/12/2026: Render /health 404 no-server; api.trevvos.com.br /health 503 a partir do ambiente de diagnóstico. A causa operacional específica da VPS/Neon não foi confirmada. Plataforma main atual não ofertava as rotas Flow antes desta mudança.

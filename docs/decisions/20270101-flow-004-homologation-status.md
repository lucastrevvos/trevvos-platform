# FLOW-004 — Homologação controlada (2027-01-01)

Issue #53. Autorização de Lucas para homologação Azure dev, OAuth e EAS Preview, sem produção/loja. FLOW-001/002/003 acumulados; main não alterada. Compare anterior: 4 commits à frente, 0 atrás de main (`98bdb876707b646f1feea59db1f59a0a897b5396`).

## Evidências verificadas
- Portal Azure: `rg-trevvos-dev` / `ca-trevvos-api-br-dev`, Brazil South, Em execução, tag environment=dev. Endpoint: https://ca-trevvos-api-br-dev.victorioussky-f1793df2.brazilsouth.azurecontainerapps.io . Tentativa HTTP /health pelo browser expirou; saúde HTTP ainda não confirmada.
- Imagem anterior observada: `ghcr.io/lucastrevvos/trevvos-api@sha256:6e005433b6e15c78211376225f840409b70b073c47dde3c3d7b050bc0bb3d8de`. Guardar para rollback manual, se necessário; confirmar novamente a revisão imediatamente antes de alterar.
- DATABASE_URL é referência ao segredo `database-url`; segredo não revelado. GOOGLE_CLIENT_ID e JWT_ACCESS_SECRET presentes; isolamento real do banco, versão das migrations e backup ainda NÃO confirmados.
- CI backend FLOW-003: https://github.com/lucastrevvos/trevvos-platform/actions/runs/53093435518 (185 unit + 98 e2e). CI Android FLOW-003: https://github.com/lucastrevvos/to-do-listrevvos/actions/runs/53093364609 (success).
- Build manual apenas de imagem branch `feat/flow-004-homologation` commit `a75c7d6788bc349c423b896047425d44fd5bab12`: https://github.com/lucastrevvos/trevvos-platform/actions/runs/53094297523 . Job deploy explicitamente restrito a main; não usa OIDC nesta branch. Confirmar conclusão/publish e digest antes de qualquer atualização da Azure.
- Expo painel em login; acesso à assinatura EAS ainda pendente.

## Gates obrigatórios
1. Operador autentica Expo, identifica projeto existente e SHA-1 da assinatura preview; manter package, slug e projectId. Não criar/substituir assinatura de produção.
2. Operador confirma destino PostgreSQL dev e backup/snapshot recuperável sem imprimir conexão. Conferir migrations pendentes e ausência/conflito de trevvos_todo; executar somente após autorização humana específica para o banco compartilhado (AGENTS.md). Não chamar rollback SQL automático. Migrations Flow são aditivas e recusam schema preexistente.
3. Confirmar imagem publicada e resultado skip do deploy; usar revisão Azure dev controlada com digest e rollback, sem atualizar produção. Validar outros produtos dev, /health, /flow/account-deletion e rotas autenticadas.
4. Google Cloud: verificar client Web Identity existente (audience), origem HTTPS exata apenas do dev, SHA-1 preview Android; não expor secrets. EAS preview: URL HTTPS dev e Web ID, flags IA só depois de verificar servidor. EAS build preview (sem submit), após API homologada.
5. Testar login/logout dois usuários, listas compartilhadas, concorrência, IA, exclusão de conta e isolamento dos outros produtos; aprovar release separadamente.

Nenhuma configuração Azure, banco, credencial Google ou Expo foi alterada até este registro. Nenhum deploy Azure ou publicação Play realizado.

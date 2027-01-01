# FLOW-002 — Identidade Google obrigatória para Trevvos Flow

Status: proposto, issue #49; supersede exclusivamente a opção de convidado anônimo do ADR FLOW-001. Decisão explícita do proprietário em 01/01/2027. Não implantar em produção sem aprovação.

- Reutilizar Identity Google (nonce de uso único, ID token validado no backend, tokens de acesso e refresh rotativos); não criar credenciais próprias.
- Todas as rotas Flow, inclusive preview de convite e IA, exigem bearer válido e sessão ativa verificada no DB. Guard específico evita mudar KM One/Commerce. Logout/revogação invalida acesso Flow imediatamente.
- Ignorar X-Guest-Id mesmo quando enviado junto com bearer. A relação interna account_links preserva IDs e relacionamentos existentes sem inferir titularidade dos registros guest. Remover o caminho de autenticação legada; não apagar dados.
- Sem migration nova: usar schema Flow de #48 e Identity atual. A chave legacy e registros continuam armazenados; sem recuperação/transferência automática. App publicado com guest não tem acesso remoto após cutover; exige atualização coordenada.
- Local no mobile: chaves de armazenamento isoladas por ID de conta, antigos dados preservados sem associá-los automaticamente. Sem sync de listas locais entre dispositivos, colaboração permanece no servidor.
- IA mantém rate limit e validação do FLOW-001, agora atrás de autenticação. Não alterar configuração do provider nem custos.
- Testes: guard ativo/revogado/ausente; colaboração autenticada, papel VIEWER, conflitos 409, convite limitado, isolamento e 401 sem login. Testes com Postgres isolado via CI; não tocar DB de produção.
- Bloqueios antes de deploy: validar migration FLOW-001 e ambiente isolado, OAuth Android/Web/nonce EAS + SHA Play, validar app real e revisar política de exclusão de conta Google Play. Exclusão Flow deve ser separada de outros produtos do Identity. Nenhum deploy, merge ou segredo alterado.

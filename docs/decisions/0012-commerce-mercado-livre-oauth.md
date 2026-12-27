# ADR 0012 — Autorização de vendedor no Commerce (TC-006.2)

## Decisão proposta

O Commerce reaproveita o Identity para autenticar o proprietário. O OAuth do Mercado Livre autoriza o acesso aos anúncios da loja. O fluxo está desligado por padrão e não altera o login do KM One.

Apenas o proprietário pode conectar um vendedor por organização nesta versão. O mesmo vendedor não pode pertencer simultaneamente a outra organização. Não há substituição implícita. Rever essa restrição para operações de agências. A permissão de conexão é independente de escrita no catálogo.

1. POST /commerce/organizations/:organizationId/channels/mercadolivre/authorize com bearer. Abrir authorizationUrl em outra janela preservando a sessão do Commerce. Uma nova tentativa invalida a anterior da mesma sessão e empresa. Validade máxima de cinco minutos.
2. GET /commerce/channels/mercadolivre/oauth/callback na API HTTPS. O callback público consome state uma vez e retorna um comprovante opaco (receipt) de até 90 segundos. Nenhum token é entregue ao navegador. A negativa invalida a tentativa.
3. POST /commerce/organizations/:organizationId/channels/mercadolivre/complete com o mesmo usuário, sessão e empresa e corpo JSON contendo receipt. A API consome a tentativa antes de chamar o provedor e verifica a permissão novamente ao persistir. Retorna connected e sellerId. Em falha, reiniciar o fluxo. Não repetir a troca automaticamente.

O comprovante impede que o callback público sozinho vincule uma conta. Na interface futura, entregar o comprovante à janela do Commerce com validação de origem e da janela remetente. Não compartilhar URL de autorização, callback, código ou comprovante. Para QA manual, usar o mesmo navegador e sessão. Uma API local e uma API Azure com bancos distintos não compartilham tentativas.

## Configuração e operação

Usar ML_ENABLED=true, ML_CLIENT_ID, ML_CLIENT_SECRET, ML_REDIRECT_URI e ML_KEY_HEX (32 bytes aleatórios em hexadecimal, exclusivos por ambiente, distintos do JWT). Fornecer os segredos pelo cofre do ambiente somente ao backend. Manter a chave estável entre réplicas e reinícios. O redirect HTTPS estático deve ser idêntico ao cadastrado no DevCenter e terminar no caminho do callback. PKCE S256 obrigatório. Não registrar queries do callback, corpos, cabeçalhos de autenticação ou respostas OAuth em telemetria e proxies.

A migration acrescenta duas tabelas no schema commerce. Tentativas vencidas são rejeitadas e limpas no próximo início. Código, verificador e tokens são cifrados com AES-256-GCM e contexto autenticado. O rollback recusa descartar conexões existentes. Este escopo não implementa renovação, desconexão, rotação de chave, interface ou importação de anúncios. Antes da ativação externa, validar configuração, isolamento de QA, logs e recuperação de falhas após concessão no provedor. Não usar dados comerciais reais.

Referência: https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao

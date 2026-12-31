# Login isolado para o Trevvos Admin

## Contexto

O app Android e a API já compartilham uma audiência Google. O painel web precisa de uma origem própria. Habilitar uma origem administrativa no cliente existente misturaria esses fluxos.

## Decisão

O login do Android mantém seu cliente original. O painel tem um cliente Web exclusivo em DEV. O servidor Next envia o ID token pelo endpoint interno POST /admin/kmone/login, com a credencial de serviço. A audiência vem somente da configuração do backend. O operador usa uma conta Gmail verificada e um UUID fixado no ambiente. A verificação usa o emissor e a assinatura do Google e consome um nonce do Identity. O navegador do operador recebe somente o cookie do painel.

Há dois estados válidos. Em cadastramento, o painel está desligado, o UUID está ausente e KMONE_ADMIN_ENROLL=true. Nesse estado somente a identidade Google indicada pode se cadastrar. A resposta pending não abre sessão. Em operação, o cadastramento está desligado, o UUID está fixado e o painel está habilitado. A combinação de modos é recusada pelo login. O servidor usa a sessão Trevvos existente de 15 minutos e descarta o token de renovação. Suporte financeiro continua separado e desabilitado por padrão.

## Operação

Usar um cliente por ambiente. DEV aceita somente a origem http://127.0.0.1:3001. Nenhum segredo OAuth é necessário. A credencial entre servidores deve ser gerada separadamente, omitida dos logs e nunca enviada ao navegador. Para desativar o painel, desligar KMONE_ADMIN_ENABLED e KMONE_ADMIN_ENROLL. Para trocar o operador, revogar a sessão antiga antes de configurar o novo UUID. O modo de cadastramento não concede acesso aos registros.

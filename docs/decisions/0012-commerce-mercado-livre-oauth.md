# ADR 0012 — Autorização de vendedor no Commerce (TC-006.2)

## Estado

Aceito em 01/01/2027 por [decisão expressa do proprietário](https://github.com/lucastrevvos/trevvos-platform/issues/65#issuecomment-8295423266), na missão TC-007, após [revisão independente favorável](https://github.com/lucastrevvos/trevvos-platform/issues/65#issuecomment-8295372248) do commit `612c5cc`. Evidências da integração no [checkpoint](https://github.com/lucastrevvos/trevvos-platform/issues/65#issuecomment-8295274493).

**Ressalvas:** o aceite cobre o desenho e a integração do código, não a ativação do canal. O OAuth continua desligado. Ativá-lo exige autorização específica, homologação com vendedor de teste, a migration aplicada no ambiente e permissões de banco próprias, que o PR #59 não concede.

## Decisão

O Commerce reaproveita o Identity para autenticar o proprietário. O OAuth do Mercado Livre autoriza o acesso aos anúncios da loja. O fluxo está desligado por padrão e não altera o login do KM One.

Apenas o proprietário pode conectar um vendedor por organização nesta versão. O mesmo vendedor não pode pertencer simultaneamente a outra organização. Não há substituição implícita. Rever essa restrição para operações de agências. A permissão de conexão é independente de escrita no catálogo.

1. POST /commerce/organizations/:organizationId/channels/mercadolivre/authorize com bearer. Abrir authorizationUrl em outra janela preservando a sessão do Commerce. Uma nova tentativa invalida a anterior da mesma sessão e empresa. Validade máxima de cinco minutos.
2. GET /commerce/channels/mercadolivre/oauth/callback na API HTTPS. O callback público consome state uma vez e retorna um comprovante opaco (receipt) de até 90 segundos. Nenhum token é entregue ao navegador. A negativa invalida a tentativa.
3. POST /commerce/organizations/:organizationId/channels/mercadolivre/complete com o mesmo usuário, sessão e empresa e corpo JSON contendo receipt. A API consome a tentativa antes de chamar o provedor e verifica a permissão novamente ao persistir. Retorna connected e sellerId. Em falha, reiniciar o fluxo. Não repetir a troca automaticamente.

4. GET /commerce/organizations/:organizationId/channels/mercadolivre/status com bearer e a mesma permissão de proprietário. Responde com connected e, se houver vínculo, sellerId. Indica o vínculo gravado, sem consultar o provedor ou garantir a validade atual dos tokens.

O comprovante impede que o callback público sozinho vincule uma conta. Em uma futura versão com transferência automática, entregar o comprovante à janela do Commerce com validação de origem e da janela remetente. Não compartilhar URL de autorização, callback, código ou comprovante. Para QA manual, usar o mesmo navegador e sessão. Uma API local e uma API Azure com bancos distintos não compartilham tentativas.

## Saída de membros e exclusão de conta

Cada tentativa pendente pertence a um membro da empresa. Quando ele sai, é removido ou exclui a conta Trevvos, o banco apaga a tentativa junto (`ON DELETE CASCADE`). O código da exclusão de conta não consulta as tabelas do canal.

A conexão concluída pertence à empresa. Ela continua ativa se quem autorizou transferir a propriedade e depois sair ou excluir a conta. O registro `connected_by` guarda apenas o UUID, que deixa de identificar a pessoa. Só o proprietário atual consulta o vínculo. Proprietário único não pode excluir a conta antes de transferir a empresa.

Como ainda não há desconexão, quem autorizou e quer encerrar o acesso precisa revogá-lo no Mercado Livre.

## Aceite pelo painel de QA

No modo conectado, entrar como proprietário e conferir a empresa em **Visão geral**. Selecionar **Conectar Mercado Livre** e abrir **Autorizar no Mercado Livre** em outra aba. Usar somente vendedor de teste. Copiar apenas o valor de `receipt` da resposta JSON, sem aspas, para o campo **Comprovante de autorização** da aba original e confirmar imediatamente. Não recarregar nem trocar de empresa durante a autorização.

Conferir o vendedor exibido, sair, entrar novamente e verificar o vínculo na mesma empresa. Uma segunda empresa vazia deve oferecer a conexão sem exibir o vendedor da primeira. O teste de navegador no CI simula o Google e a troca de código do Mercado Livre em banco descartável. O aceite com o provedor real é separado.

## Configuração e operação

Usar ML_ENABLED=true, ML_CLIENT_ID, ML_CLIENT_SECRET, ML_REDIRECT_URI e ML_KEY_HEX (32 bytes aleatórios em hexadecimal, exclusivos por ambiente, distintos do JWT). Fornecer os segredos pelo cofre do ambiente somente ao backend. Manter a chave estável entre réplicas e reinícios. O redirect HTTPS estático deve ser idêntico ao cadastrado no DevCenter e terminar no caminho do callback. PKCE S256 obrigatório. Não registrar queries do callback, corpos, cabeçalhos de autenticação ou respostas OAuth em telemetria e proxies.

A migration acrescenta duas tabelas no schema commerce. Tentativas vencidas são rejeitadas e limpas no próximo início. Código, verificador e tokens são cifrados com AES-256-GCM e contexto autenticado. O rollback recusa descartar conexões existentes. A versão da migration mudou de `20261227190000` para `20270102010000` na integração com a `main`, antes de qualquer aplicação em banco compartilhado. Um banco local que tenha aplicado a versão antiga deve ser recriado. Este escopo não implementa renovação, desconexão, rotação de chave, transferência automática do comprovante ou importação de anúncios. Antes da ativação externa, validar configuração, isolamento de QA, logs e recuperação de falhas após concessão no provedor. Não usar dados comerciais reais.

Referência: https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao

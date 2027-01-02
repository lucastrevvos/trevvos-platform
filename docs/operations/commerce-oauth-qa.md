# Homologação do OAuth Mercado Livre (TC-008)

Roteiro para o aceite com o provedor real, na [Issue #68](https://github.com/lucastrevvos/trevvos-platform/issues/68).
O desenho está no [ADR 0012](../decisions/0012-commerce-mercado-livre-oauth.md).

**A fase 2 exige autorização específica do proprietário.** Nada aqui publica, altera Azure ou usa banco
compartilhado. Use somente vendedor de teste e empresas fictícias.

## Ambiente escolhido

Tudo roda no computador de quem homologa, sobre o [banco descartável da missão](mission-environments.md):

| Parte | Endereço |
|---|---|
| Web do Commerce | `http://127.0.0.1:5174` |
| API | `http://127.0.0.1:3000` |
| Retorno do OAuth | `https://commerce-qa.test/commerce/channels/mercadolivre/oauth/callback` |

O Mercado Livre não chama a API: ele redireciona o navegador. Por isso o retorno não precisa estar na
internet, e início, retorno e confirmação usam sempre a mesma API e o mesmo banco. Ficam de fora:

- **Ambiente dev da Azure:** o banco tem dados pessoais e é compartilhado com KM One e Flow.
- **Túnel público:** exporia a API e faria o código de autorização passar por terceiros.

O iniciador `scripts/commerce-qa/qa.mjs`:

- verifica a identidade do banco da missão e recusa arquivos `.env`;
- escuta só em `127.0.0.1`, e o HTTPS atende apenas a rota de retorno;
- abre um Chrome ou Edge dedicado, com perfil temporário apagado ao final;
- pede o client secret sem exibi-lo e o mantém só em memória;
- gera `ML_KEY_HEX` e o segredo do JWT a cada início, e os descarta ao parar;
- registra só método, rota e status, sem parâmetros, corpo, cabeçalhos ou identificadores.

### Por que um nome próprio e um navegador dedicado

O DevCenter recusou `localhost` em 01/01/2027. O nome do retorno precisa parecer público sem existir
na internet: se existisse, abrir o endereço em outro navegador entregaria o código a outro servidor.

- **`commerce-qa.test` é o padrão.** O final `.test` é reservado e nunca é registrado.
- **Não use `commerce-qa.trevvos.com.br`.** O domínio tem um DNS curinga, e esse nome já leva à Vercel.
- **Se o DevCenter recusar `.test`:** `--host commerce-qa.api.trevvos.com.br`, que em 01/01/2027 não
  existia no DNS. O iniciador confere isso a cada uso e recusa qualquer nome que resolva para um
  endereço diferente de `127.0.0.1`.

Só o navegador dedicado associa o nome a `127.0.0.1`, e ele não usa proxy. O certificado é gerado a cada
início, com uma chave nova mantida em memória. Não é preciso editar o `hosts`, criar DNS ou instalar certificado.
**Se aparecer aviso de certificado, pare: não o aceite.**

Limite: o navegador recebe uma **exceção para essa chave**, não uma fixação exclusiva. Ele continua
aceitando certificados normalmente válidos e, para a chave da exceção, não confere nem o nome. Por isso o
iniciador verifica antes que o certificado está no prazo e vale só para o nome do retorno; se não, o
navegador não abre. O isolamento também não protege contra outros programas do mesmo usuário.

## Configuração

| Item | Origem | Secreto |
|---|---|---|
| `ML_ENABLED`, `ML_REDIRECT_URI`, `ML_KEY_HEX`, JWT, `DATABASE_URL` | iniciador | sim, exceto os dois primeiros |
| `ML_CLIENT_ID` | aplicação de teste no DevCenter | não |
| `ML_CLIENT_SECRET` | DevCenter, digitado no terminal | **sim** |
| `GOOGLE_CLIENT_ID` | cliente Web de teste da TC-005.2 | não |

Nunca envie o client secret, o código, o `state` ou o comprovante por chat, Issue ou captura de tela.

## Preparação pelo proprietário 🔒

1. **Aplicação de teste no DevCenter**, separada de qualquer uso futuro em produção:
   - redirect exatamente igual ao da tabela, sem porta nem barra final, acrescentado sem remover os
     existentes;
   - PKCE ligado;
   - menor permissão possível. O fluxo também precisa de refresh token (`offline_access`): sem ele, a
     conexão é recusada.
2. **Vendedor de teste.** A conta precisa ser a principal, não a de um colaborador.
3. **Cliente Google de teste** com a origem `http://127.0.0.1:5174`.

Se o DevCenter recusar também o nome alternativo, **pare**. Não use Azure, túnel ou nome público.

### Criar o vendedor de teste 🔒

Só se ainda não existir um. Cria **um** vendedor no Brasil (MLB) pela
[API oficial](https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes), com um token temporário
da conta do proprietário. Não usa o Commerce nem o banco. O limite é de 10 por conta, sem exclusão, e a
senha **não pode ser recuperada** no provedor.

Em um PowerShell próprio, fora de qualquer chat:

```powershell
node scripts/commerce-qa/test-seller.mjs create --ml-client-id <APP_ID>
```

1. Cole o client secret com o **botão direito do mouse**: ele não aparece na tela, e Ctrl+V pode não colar.
   Compare a quantidade de caracteres informada com a do original. Se diferir, use Ctrl+C e recomece.
2. No navegador dedicado, entre com a **conta do proprietário** e autorize só o aplicativo de teste.
   Ele fecha sozinho, e o perfil é apagado. Com aviso de certificado, pare.
3. Digite `CREATE`. O pedido é enviado uma única vez.
4. Guarde as credenciais no gerenciador de senhas. Enter limpa a janela e o histórico dela.
5. Digite `REVOKE` **somente se a conta nunca tinha autorizado esse aplicativo antes**. Na dúvida, tecle
   Enter: remover pararia outros usos dele, como um vínculo no ambiente DEV.

As credenciais também ficam em `.mission/test-seller.protected`, fora do Git e cifradas pelo Windows para
este usuário; `test-seller.mjs show` as mostra de novo. Outros programas do mesmo usuário poderiam lê-las.

- **`The result is UNKNOWN`:** o vendedor pode existir. Não repita nem apague `.mission/test-seller.json`,
  que bloqueia um novo pedido. Registre na Issue, sem dados da resposta.
- **`did not return a valid token (...)`:** nenhum vendedor foi pedido. O motivo entre parênteses não contém
  dados privados e pode ir para a Issue:
  - `invalid_client`: o ID ou o client secret está errado;
  - `invalid_grant`: código vencido ou já usado, ou redirect diferente do cadastrado;
  - `unauthorized_application`: aplicativo bloqueado no provedor;
  - `invalid_operator_user_id`: a conta é de colaborador, não a principal;
  - `no answer`: falha de rede. Nos demais casos, pare e registre.
- **Permissões:** o comando pede só `write`, que o provedor associa a POST, e não pede leitura nem acesso
  offline. Na prática, o provedor ignorou o pedido e devolveu também leitura, acesso offline e permissões
  administrativas. O proprietário [aceitou esse conjunto exato](https://github.com/lucastrevvos/trevvos-platform/issues/68#issuecomment-8309584388),
  só para o aplicativo de teste e só para criar este vendedor. O refresh token é descartado. Qualquer outro
  conjunto é recusado: com `The permissions are neither ...`, nada foi criado. Pare e registre na Issue. Não mude o aplicativo no DevCenter por conta própria.
- **`The authorization ... MAY REMAIN`:** o processo parou depois do consentimento, sem pedir o vendedor.
  Revise o aplicativo nas autorizações da conta. Remova só se ela nunca o tinha autorizado antes.
- Se `REVOKE` não for oferecido, ou falhar, remova o acesso do aplicativo manualmente ao terminar. Não deixe
  essa autorização ativa. Antes de tentar de novo, confira se não restou uma da tentativa anterior.
- Ctrl+C cancela com segurança. Não feche a janela do terminal durante o processo.
- Depois, use apenas o vendedor de teste na homologação, nunca a conta do proprietário.

## Execução

Na raiz da worktree da missão, com `npm ci` feito em `src/backend` e em `src/frontend/trevvos-commerce`:

```text
cd src/backend && npm run build && cd ../..
node scripts/mission-env/cli.mjs up tc-008
node scripts/mission-env/cli.mjs migrate tc-008
node scripts/commerce-qa/qa.mjs check tc-008
```

`check` não inicia nada. Antes de mexer no DevCenter, teste o caminho do retorno, sem banco, OAuth ou
segredo:

```text
node scripts/commerce-qa/qa.mjs probe
```

O navegador dedicado deve mostrar o mesmo código do terminal, sem aviso de certificado. Depois da
autorização, em um terminal interativo:

```text
node scripts/commerce-qa/qa.mjs start tc-008 --google-client-id <ID> --ml-client-id <ID>
```

A tela inicial deve mostrar `API local` e o botão do Google. **Se aparecer `DEMONSTRAÇÃO`, pare e registre
na Issue.** A interface roda em processo separado, sem receber segredos do backend.

Use **somente** o navegador que o iniciador abrir, em todas as abas. Antes de conectar, abra nele o
endereço do retorno, sem parâmetros: a resposta esperada é `Invalid or expired authorization`.

Parar o iniciador encerra a sessão e invalida tentativas em andamento. O vínculo gravado permanece.

## Aceite

- [ ] Entrar com a conta de teste e criar as empresas fictícias A e B.
- [ ] Em A, **Conectar Mercado Livre**. Conferir na URL aberta `code_challenge_method=S256` e o redirect.
- [ ] Autorizar com o vendedor de teste, copiar só o valor de `receipt` e confirmar em até 90 segundos.
- [ ] O vendedor exibido é o da conta de teste.
- [ ] Recarregar, sair e entrar: A continua vinculada, e B oferece a conexão sem mostrar o vendedor.
- [ ] Em B, negar a autorização: aparece erro e nenhum vínculo.
- [ ] Com um segundo usuário de teste sem acesso à empresa A, ela não aparece.
- [ ] O terminal mostra só rotas e status.

Registre na Issue commit, data, resultado de cada item e erros. O identificador do vendedor pode ser
abreviado. "Vinculado" indica o que foi gravado, não que o token ainda vale.

## Encerramento

1. **Revogar o acesso do vendedor de teste** na conta dele, no Mercado Livre. O sistema ainda não tem
   desconexão, e a chave descartada impede usar os tokens gravados. O Trevvos seguirá mostrando o vínculo.
2. Fechar o navegador dedicado, ou usar Ctrl+C, e **esperar a confirmação** `Everything stopped and the
   browser profile was removed.` Depois, parar o banco com `cli.mjs stop tc-008`.
   - Se aparecer `The browser profile was NOT removed`, o perfil pode guardar o histórico e a sessão de
     teste. Feche aquele navegador e apague **somente** a pasta indicada, no diretório temporário.
   - Se o iniciador for morto à força, não há mensagem. Procure pastas `trevvos-commerce-qa-*` criadas
     naquele horário. Na dúvida sobre a origem de uma pasta, não a apague.
3. Renovar o client secret ou remover a aplicação de teste, conforme decisão do proprietário.
4. Remover o banco só com aprovação. Reverter a migration não serve para limpar: ela recusa apagar
   conexões existentes, de propósito.

Se o comprovante, o código ou o client secret vazar, revogue o acesso e renove o client secret na hora.

## Antes de um ambiente compartilhado

Fora do escopo desta homologação. Cada item exige autorização própria:

- **Migration:** `20270102010000` é a única pendente prevista em dev e produção. O runbook do PR #59 ainda
  lista as oito anteriores, já aplicadas, e precisa ser atualizado. Confirme com `dbmate status`.
- **Permissões:** o PR #59 não cobre estas tabelas. O mínimo, validado em PostgreSQL 18 descartável com os
  papéis do #59, é:

  ```sql
  GRANT SELECT, INSERT, DELETE, UPDATE (state_hash, verifier_box, code_box, receipt_hash, expires_at)
    ON commerce.ml_oauth_attempts TO trevvos_prod_app;
  GRANT SELECT (organization_id, seller_id), INSERT ON commerce.ml_connections TO trevvos_prod_app;
  ```

  A API conecta vendedores, mas não lê tokens nem altera ou apaga conexões. Criar empresas e convites
  exige outras permissões, também ausentes do #59.
- **Logs:** a API não registra requisições, mas o proxy da Azure e qualquer telemetria precisam ser
  conferidos para não guardar a query do retorno.
- **Segredos:** `ML_KEY_HEX` fixo por ambiente, no cofre, igual em todas as réplicas.

## Regras do provedor

Consultadas em 01/01/2027 por trechos da busca, porque o site recusa leitura automática. **Confirme no
DevCenter antes da fase 2.**

- O redirect deve ser idêntico ao cadastrado e sem partes variáveis. Há exemplos oficiais com
  `localhost`, mas o DevCenter o recusou. Não há confirmação de que aceite `.test`.
  [Autenticação](https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao)
- PKCE é opcional na aplicação. Colaborador não pode autorizar (`invalid_operator_user_id`).
- Até 10 usuários de teste por conta, que não podem ser excluídos e expiram sem uso. Criá-los pela API
  exige um token já emitido, e a senha só aparece na criação.
  [Testes](https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes)
- Revogar o acesso invalida os dois tokens.
  [Gerenciar aplicativo](https://developers.mercadolivre.com.br/pt_br/gerencie-seu-aplicativo)

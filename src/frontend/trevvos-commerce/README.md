# Trevvos Commerce — TC-005.2

Use Node.js 24 e npm ci neste diretório. Acesse http://127.0.0.1:5174.

- npm run dev abre a demonstração em memória. Recarregar restaura os exemplos.
- npm run dev:api ativa o proxy local para a API em 127.0.0.1:3000. Não há retorno automático à demonstração em caso de falha.

## Ambiente conectado

1. Use o backend conforme o README de src/backend, com banco local isolado e migrations aplicadas. Confira o destino antes de qualquer escrita. Inicie com npm run start:dev na pasta do backend.
2. Use um cliente web Google de teste com a origem http://127.0.0.1:5174 cadastrada. Defina VITE_GOOGLE_CLIENT_ID no ambiente do terminal do frontend com o mesmo ID público de GOOGLE_CLIENT_ID da API. Nunca use segredos em VITE_*.
3. Execute npm run dev:api. Entre com uma conta de teste, crie uma empresa e um produto, registre uma entrada e confira o saldo. Recarregue e entre novamente com a mesma conta. Confira a persistência. Use Sair para revogar a sessão.

## Decisão de integração local

O modo conectado existe somente no servidor de desenvolvimento. O build continua sendo a demonstração. O navegador obtém um desafio da API e usa o nonce no Google Identity Services. A API verifica a identidade e controla as permissões. Os tokens Trevvos ficam somente em memória. Respostas 401 concorrentes compartilham uma renovação. Recarregar descarta a sessão local sem revogá-la no servidor. A publicação depende de revisão de sessão, HTTPS, configuração de origem e validação Google real. O carregamento de detalhes por produto e saldo por variante é destinado a catálogos pequenos.

## Validação

npm test executa os testes do adaptador e da demonstração. npm run build verifica TypeScript e empacotamento. O job browser usa Chrome, API NestJS e PostgreSQL descartável. Somente o provedor Google é simulado. Não usa Neon, segredos externos ou contas reais.


## Homologação manual TC-005.2 — Google real, banco descartável

O CI com Google simulado comprova o fluxo de integração, mas não substitui esta homologação. Use somente contas de teste e dados fictícios. Não altere o OAuth usado em produção pelo KM One, os bancos Neon compartilhados, as migrations existentes ou a infraestrutura Azure.

### Preparação (Windows / Git Bash, com Docker Desktop)

No repositório limpo, confira o estado do Git antes de trocar a branch. Se houver mudanças locais, pare e preserve-as.

```bash
git status --short --branch
git fetch origin
git switch feat/commerce-005-api
git merge --ff-only origin/feat/commerce-005-api
git merge origin/main
```

Se o merge apresentar conflitos, pare para revisão. Confirme Node.js 24 e Docker em execução; use as portas locais 3000, 5174 e 55432 livres. Crie um cliente OAuth do tipo aplicação web exclusivo para teste, com a origem `http://127.0.0.1:5174` autorizada. Se o app estiver no modo de teste do Google, habilite somente a conta de QA. Não inclua client secret no frontend nem envie tokens em logs ou capturas.

A partir da raiz, no terminal do backend:

```bash
docker run --rm -d --name trevvos-commerce-qa \
  -e POSTGRES_DB=commerce_qa \
  -e POSTGRES_PASSWORD=commerce_qa_local \
  -p 127.0.0.1:55432:5432 postgres:17
docker exec trevvos-commerce-qa pg_isready -U postgres -d commerce_qa
```

Aguarde a resposta `accepting connections`; repita apenas a verificação de prontidão se necessário. Se o container não tiver sido criado nesta sessão, pare e investigue. Em seguida, no mesmo terminal:

```bash
cd src/backend
npm ci
export DATABASE_URL='postgres://postgres:commerce_qa_local@127.0.0.1:55432/commerce_qa?sslmode=disable'
export DBMATE_MIGRATIONS_DIR=./migrations
export DBMATE_NO_DUMP_SCHEMA=true
export JWT_ACCESS_SECRET="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
export GOOGLE_CLIENT_ID='SUBSTITUIR_PELO_CLIENT_ID_WEB_DE_TESTE'
export PORT=3000
export TRUST_AZURE_PROXY=false
npm run db:migrate
npm run start:dev
```

Substitua o placeholder do client ID antes de iniciar. As variáveis exportadas apontam explicitamente para o PostgreSQL local descartável e prevalecem sobre o .env; não execute a migration se o destino for diferente do indicado. Em outro terminal, na raiz:

```bash
cd src/frontend/trevvos-commerce
npm ci
export VITE_GOOGLE_CLIENT_ID='MESMO_CLIENT_ID_WEB_DE_TESTE'
npm test
npm run build
npm run dev:api
```

Abra `http://127.0.0.1:5174`. O modo conectado deve mostrar API local, não demonstração. Não prossiga se aparecer outro ambiente.

### Checklist de aceite

- [ ] Login com Google real: conta autorizada, desafio de login aceito e nenhuma credencial Trevvos em localStorage ou sessionStorage.
- [ ] Criar empresa fictícia A, cadastrar produto SKU QA-001, adicionar variante, editar preço.
- [ ] Registrar entrada de 7 unidades, saída de 2; saldo 5. Tentar saída de 6; recusa e saldo 5 preservado.
- [ ] Criar empresa fictícia B; verificar que o SKU e as movimentações da A não aparecem na B. Alternar e confirmar os dados da A.
- [ ] Recarregar página, autenticar novamente na mesma conta; conferir catálogo, preço, saldo e histórico persistidos.
- [ ] Sair, confirmar retorno à tela de login. A revogação da sessão impede renovação; JWT já emitido pode continuar válido até expiração conforme o contrato atual de Identity.
- [ ] Interromper API local, tentar consultar catálogo; verificar erro explícito, sem retorno silencioso à demo. Reiniciar API e confirmar recuperação.
- [ ] Verificar navegação por teclado e mensagens de erro visíveis; repetir `npm test` e `npm run build`.
- [ ] Registrar commit testado, resultados e quaisquer falhas na PR #31, sem tokens, e-mails pessoais ou segredos.

Encerre os dois servidores com Ctrl+C. Remova somente o container de QA criado neste roteiro com `docker stop trevvos-commerce-qa`. Os dados descartáveis não devem ser usados para trabalho posterior.

A PR permanece em rascunho até a homologação real e a revisão do diff atualizado e do CI. Uma aprovação aqui conclui a integração local, **não autoriza publicação em produção**. O build atual ainda é uma demo; publicação conectada, revisão de sessão/HTTPS e configuração de origem têm gate próprio. A próxima funcionalidade de produto é a primeira integração de canal (Mercado Livre), após a fundação homologada. MCP será uma missão de aprendizado separada, inicialmente somente leitura sobre funcionalidades estáveis.

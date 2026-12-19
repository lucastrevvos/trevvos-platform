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

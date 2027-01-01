# Flow — origem pública dos convites (FLOW-004)

## Contexto

O GitHub #53 registra que o convite via `trevvos.com.br/invite/...` falhava por TLS no apex e 404 no www. O token manual e o scheme móvel já foram homologados. O domínio do site e KM One não fazem parte desta mudança.

## Decisão

- Servir a página pública `GET /flow/invite/:token` pelo backend do Flow, sem consultar/expor dados de lista e sem aceitar o convite automaticamente.
- Somente tokens base64url de 32 caracteres (formato emitido pelo backend) são renderizados; autorização, expiração, revogação e uso continuam nas rotas autenticadas.
- Cabeçalhos no-store, no-referrer, noindex e CSP restritiva; abrir o app mediante ação explícita. Token manual e Play Store como alternativas.
- Mobile gera a URL a partir do ambiente de API da build. A API usa `FLOW_PUBLIC_ORIGIN` (origem HTTPS, sem path/query/credenciais) na resposta `webLink`/`inviteUrl`; o valor de homologação deve ser a origem da API dev. Padrão: `https://api.trevvos.com.br`. Eventual hostname próprio é decisão de publicação posterior, não uma alteração de DNS nesta missão.
- Corrigir apenas a diretiva CSP de imagem do login Google na página de exclusão para `img-src data:`, que resolve a advertência observada e não modifica autenticação.

## Aceite

- Testes unitários de formato, URLs e HTML e E2E de cabeçalhos e privacidade.
- Verificar em staging o link HTTPS, abertura por toque em Android, login e aceite com contas distintas.
- Sem migrations, alteração de identidade ou DNS; sem deploy de produção.

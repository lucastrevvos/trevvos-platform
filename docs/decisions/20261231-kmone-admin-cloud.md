# Publicação do Trevvos Admin na Azure

## Decisão

Cada ambiente recebe um Container App próprio com Next.js standalone, sem acesso direto ao banco. A entrada HTTPS permite atender o operador em redes móveis. A tela de entrada é acessível pela internet. As consultas passam pela sessão cifrada, pela API autenticada, pelo UUID e pela auditoria. O vínculo inicial deve continuar desligado. A lista de ações do servidor web exclui suporte financeiro. Não há restrição por IP. A verificação em duas etapas é configurada na conta Google e não é imposta pelo código.

## Entrega

O workflow KM One Admin DEV testa a imagem sem login na Azure em pull requests. Na main publica em GHCR e atualiza apenas o painel DEV. Reutiliza o ambiente existente, com zero a uma réplica. O provisionamento resolve na Azure a credencial de leitura do registro e o segredo do painel daquele ambiente. Não exportar segredos, nem conceder acesso à base ao painel. Se faltar permissão da identidade de deploy, usar o operador da assinatura para provisionar, sem ampliar automaticamente os papéis de CI.

Registrar a origem HTTPS exata do DEV no cliente de homologação e testar a conta antes da promoção. Em produção executar bash infra/kmone-admin/deploy.sh prod sha256:... com a imagem testada. Criar somente os registros DNS de validação e o CNAME de admin. Associar certificado gerenciado e autorizar https://admin.trevvos.com.br no cliente Google de produção. Validar /health, origem indevida (403), consulta sem sessão (401), autenticação Google, listagem e auditoria. Confirmar a revisão anterior e o digest antes de promover. Para voltar, executar o mesmo comando com o digest anterior. Na primeira publicação, em caso de falha, desligar a entrada do painel. O serviço Android não é alterado.

## Operação

O endereço local continua disponível para contingência. Rotação de credenciais exige atualizar as duas aplicações e reiniciar a revisão do painel. O deploy de imagem preserva as associações de domínio. Monitorar inícios a frio, erros de login e respostas 429. Evitar registrar cookies, cabeçalhos de serviço ou conteúdo dos pedidos.

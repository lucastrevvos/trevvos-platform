# KM One • Consulta administrativa por motorista

Proposta de 31 de dezembro de 2026. Homologação pendente.

## Problema

O health pode passar mesmo quando a API não consegue gravar uma autorização. Importar arquivos manualmente também esconde a defasagem entre o aparelho e o servidor. Precisamos separar saúde do serviço, atividade observada e diagnóstico de uma conta.

## Decisão

Usar o monólito NestJS e consultas parametrizadas dos módulos responsáveis por cada domínio. A interface Next.js consome somente um intermediário da mesma origem. O servidor Next não recebe acesso ao banco. Sem novo SDK no Android ou duplicação da base no painel.

A API valida o token, a conta administrativa configurada e a sessão ativa em cada pedido. Há um único operador nesta fase. Para uma equipe, migrar para permissões por função e escopo, sem compartilhar contas. A restrição por IP ou rede no proxy é defesa adicional. O servidor do painel envia uma credencial dedicada apenas à rota administrativa. A API recusa uma sessão comum do Android sem essa credencial. O painel protege o token com AES-GCM em cookie HttpOnly vinculado à origem. A chave de sessão é derivada do segredo interno. Para rotação, atualizar ambos os serviços e autenticar novamente.

O painel mostra a cidade de trabalho atual, sem inferir onde uma oferta ocorreu. A lista expõe nome e e-mail para localizar a conta. Restringir o acesso ao operador designado. As métricas de ofertas contam recebimentos no servidor. O horário de gravação dos registros não comprova que o dispositivo está online.

## Limites de finalidade

Preservar a separação entre cópia pessoal, estatísticas de mercado e diagnóstico financeiro. Nenhum dos dois primeiros fluxos cria autorização de suporte. A consulta financeira exige habilitação específica, solicitação documentada e aprovação temporária para o par operador/motorista. Não há criação de permissão pela interface. A aprovação externa precisa garantir a evidência do pedido. O código verifica a concessão no banco, sem verificar o sistema de chamados. Manter a função desligada até formalizar esse processo e revisar os avisos ao motorista.

Retornar apenas somas em centavos, número de registros e cobertura de valores por categoria nos últimos 30 dias. Uma categoria com um único lançamento pode revelar seu valor. Não calcular lucro ou fazer ranking. Proibir exportações e captura de corpos ou cabeçalhos de autenticação na telemetria. Consultas autorizadas e recusas de chamado são auditadas na transação. Sessões inválidas, operadores externos e operações revertidas por erro não produzem linha de auditoria. Medir essas falhas separadamente. A auditoria contém identificadores pessoais. Definir retenção, acesso e descarte antes da ativação.

## Consequências

As leituras exigem gravação de auditoria. O operador perde acesso se a auditoria falhar. O papel compartilhado da API já manipula os registros do app. As permissões do novo esquema evitam autoaprovação por esse papel, mas não isolam um comprometimento do processo da API. Considerar uma credencial dedicada antes de ampliar o acesso. Reavaliar índices e paginação por cursor com dados de volume real. Não escalar o polling para muitas sessões sem medir o custo.

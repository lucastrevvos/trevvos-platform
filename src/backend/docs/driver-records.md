# Registros privados do KM One

POST /drivers/me/records/sync usa Bearer da sessão ativa. O motorista vem da sessão.
A autorização para ofertas é independente. A cópia pessoal não autoriza o uso estatístico.
Não registrar corpos, tokens ou valores em logs. Não conceder a leitura dessas tabelas ao painel coletivo.

Cada ativação explícita cria um UUID v4 por instalação e conta (stream). Todos os pedidos incluem
version 1 e stream. A ação enable registra a autorização. A ação batch recebe seq crescente
e changes com até 50 itens distintos. Uma sequência repetida apenas confirma a anterior.
Cada item tem key em SHA-256 do tipo e ID local, kind, atMs em Unix ms e cents quando conhecido.
Distâncias em metros, tempos em segundos, volume em mL. Valores ausentes continuam nulos.
DELETE usa apenas key e kind. A ação revoke remove os registros dessa ativação
e preserva um marcador para bloquear reenvios atrasados. Excluir o motorista remove também os marcadores.

## Homologação

1. Em banco isolado, aplicar migrations incluindo 20261230150000 e 20261230183000. Validar permissões do usuário da API em ambas as tabelas. Rodar npm test e npm run test:e2e com a configuração de testes do projeto.
2. Implantar API de desenvolvimento antes do app. Sem autorização, confirmar ausência de envio.
3. Autorizar em Configurações, conferir o histórico prévio, editar e apagar offline, reabrir conectado.
   Repetir a sincronização. Conferir se a corrida particular aparece uma vez. Revogar offline e reconectar.
4. Validar a exclusão da conta, inclusive o procedimento operacional de exclusão do motorista.
   Revisar política de privacidade, retenção e declaração de dados financeiros na Play antes da distribuição.
   Para interromper o lançamento, manter a rota de revogação disponível. A migration down apaga os dados.

## Conferência agregada em ambiente de teste

~~~sql
SELECT kind, count(*) AS registros, count(DISTINCT driver_id) AS motoristas,
       max(synced_at) AS ultima_gravacao
FROM public.driver_records
GROUP BY kind ORDER BY kind;
~~~

A versão inicial só envia do celular para a API. Sem restauração, conciliação entre aparelhos
ou envio com o processo encerrado. Perder os dados do app pode impedir a revogação pelo aparelho.
A remoção integral do motorista no servidor continua necessária no fluxo de exclusão da conta.

## Decisões independentes

A API aceita clientes anteriores com controle inicial zero. Para cada alteração, enviar
`action=policy`, `control` inteiro crescente, `paused` booleano e `marketVersion` 0 (fora) ou 1 (autorizado).
Repetir a mesma revisão com os mesmos campos é seguro. A partir da primeira alteração, cada batch
precisa trazer o mesmo control. Pedidos antigos ou durante a pausa recebem 409.
O app interrompe o envio de registros localmente enquanto aguarda confirmação da API.

- Pausar mantém a cópia e a decisão estatística. Retomar envia o saldo das edições locais.
- Sair das estatísticas limpa a associação ao município para as corridas dessa ativação.
  Entrar novamente não reclassifica o histórico.
- Revogar a sincronização exclui a cópia e encerra a participação dessa instalação.
- A ação erase exclui os registros de todas as ativações vinculadas à conta no servidor.
  O stream serve como identificador da solicitação. Sem ativação local, gerar um novo UUID.
  Uma repetição não apaga ativações posteriores. Os marcadores permanecem até a exclusão do motorista.
  Não altera ofertas, login ou os arquivos locais de qualquer aparelho.

## Indicador mensal interno

Somente novas corridas RIDE com valor positivo, plataforma Uber ou 99, município declarado válido na
data da corrida e autorização específica vigente são elegíveis. O município indica área de trabalho
declarada e pode diferir do lugar da corrida. O horário segue America/Sao_Paulo.
A métrica é a mediana das médias individuais dos valores das corridas salvas, arredondada em reais.
Cada motorista pesa uma vez por mês, município e plataforma. Não mede lucro nem corridas concluídas.

Fechamento manual via public.close_record_market_month com o primeiro dia de um mês concluído.
Operação única, sem agendamento. Após o fechamento, alterações tardias não recalculam a série.
Um grupo precisa de 20 motoristas distintos. O valor é uma escolha inicial de engenharia.
O painel deve receber apenas SELECT em public.record_market_monthly, com papel dedicado e sem acesso
a tabelas individuais ou à função. Não conceder privilégios públicos.

Antes do primeiro fechamento real, revisar risco de reidentificação, cruzamentos, retenção e informação
ao titular. O limiar e o arredondamento não garantem anonimização. Manter o fechamento e o painel
desligados enquanto a revisão estiver pendente. Não há concessão automática ao painel nem endpoint público.
Homologar pausa offline, retomada, revogação da estatística e exclusão entre dois aparelhos.
Rollback de schema perde decisões de pausa e consentimento. Bloquear a ingestão antes de qualquer rollback.

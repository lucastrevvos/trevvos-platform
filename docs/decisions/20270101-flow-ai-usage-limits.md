# Flow: limites e registro de uso da IA (FLOW-005)

Status: proposto. Aplica o [ADR 0003](0003-ai-usage-ledger.md) ao Flow.

## Contexto

Até a FLOW-004, `/ai/suggestions/list-items` exigia login, limitava o tamanho da entrada e a
resposta a 300 tokens, e aceitava 3 pedidos por minuto por IP. Esse contador fica em memória:
zera quando o container reinicia ou escala a zero e não limita o total. Uma conta podia fazer
mais de 4 mil pedidos por dia por IP. Não havia registro de consumo nem motivo das falhas.

## Decisão

- Tabela `trevvos_todo.ai_usage`, só com metadados: conta, operação, provedor, modelo, status,
  tokens e datas. Nunca título, itens, prompt ou resposta.
- Cada tentativa é reservada no banco **antes** da chamada ao provedor, sob lock. Falhas também
  contam, para que erros repetidos não furem o orçamento.
- Janela móvel de 24 h: `AI_SUGGESTIONS_DAILY_USER_LIMIT` (20) e
  `AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT` (500). Valor ausente ou inválido usa o padrão; `0` bloqueia.
- Limite da conta responde 429 `AI_USER_LIMIT`; limite global responde 503 `AI_GLOBAL_LIMIT`.
  O limite de 3 por minuto por IP continua.
- Ao excluir a conta Flow, `user_id` vira nulo. A linha continua no total global, então recriar
  a conta não renova o orçamento.
- Linhas com mais de 90 dias são apagadas na reserva seguinte. Sem uso da IA não há limpeza.
- Logs registram apenas o motivo da falha (ex.: `Provider status 429`), sem conteúdo.

## Fora do escopo

Preço, custo e moeda por chamada e chave de idempotência, previstos no ADR 0003, não são
gravados: o custo é calculável por modelo e tokens, e o app não repete pedidos sozinho.
Rever se houver outro provedor, plano pago ou uso por outro módulo.

## Consequências

- **A migration precisa rodar antes da imagem.** Sem a tabela, a IA e a exclusão de conta falham.
- A imagem anterior funciona com o schema novo, porque a tabela é aditiva.
- O limite de gasto no painel da OpenAI continua necessário como segunda barreira.

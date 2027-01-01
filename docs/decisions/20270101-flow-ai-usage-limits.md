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
- O lock e a contagem ficam no PostgreSQL, então valem para todas as réplicas da API.
- A conexão com o banco é liberada antes da chamada à OpenAI; lentidão dela não ocupa o pool.
- Janela móvel de 24 h: `AI_SUGGESTIONS_DAILY_USER_LIMIT` (20) e
  `AI_SUGGESTIONS_DAILY_GLOBAL_LIMIT` (500). Valor ausente ou inválido usa o padrão; `0` bloqueia.
- Limite da conta responde 429 `AI_USER_LIMIT`; limite global responde 503 `AI_GLOBAL_LIMIT`.
  O limite de 3 por minuto por IP continua.
- Ao excluir a conta Flow, `user_id` vira nulo. A linha continua no total global, então recriar
  a conta não renova o orçamento.
- Linhas com mais de 90 dias são apagadas na reserva seguinte. Sem uso da IA não há limpeza.
- Logs registram apenas o motivo da falha (ex.: `Provider status 429`), sem conteúdo.

## Modelo e custo

**Decisão de Lucas (01/01/2027): manter `gpt-4o-mini`.** A OpenAI lista o desligamento desse modelo
em **14/01/2027** e indica `gpt-6-luna`
([fonte](https://developers.openai.com/api/docs/deprecations)). O código aceita os dois. Quando a
troca for aprovada, basta mudar `AI_SUGGESTIONS_MODEL`. Se o modelo sair do ar antes, só as
sugestões falham (502); as listas continuam funcionando.

A entrada é cortada em 8.000 bytes, retirando os últimos itens. Antes, 50 itens com caracteres
incomuns passavam de 18 mil tokens. Listas comuns cabem inteiras.

Preços por milhão de tokens em 01/01/2027: `gpt-4o-mini` US$ 0,15 de entrada e US$ 0,60 de saída;
`gpt-6-luna` US$ 0,10 e US$ 0,50. Teto de 15 mil pedidos por mês (500 por dia):

| Cenário | Entrada | Saída | `gpt-4o-mini` por mês | `gpt-6-luna` por mês |
| --- | --- | --- | --- | --- |
| Lista comum, 10 itens | 114 | 44 | US$ 0,65 | US$ 0,50 |
| 50 itens longos, saída máxima | 1.237 | 300 | US$ 5,48 | US$ 4,11 |
| Pior caso técnico | 8.100 | 300 | US$ 20,93 | US$ 14,40 |

Entrada calculada com o tokenizador `o200k_base`; saída comum estimada. Não inclui impostos nem
câmbio. O consumo real vem desta consulta, somente leitura:

```sql
SELECT model, status, count(*), avg(input_tokens)::int AS entrada, avg(output_tokens)::int AS saida,
       max(input_tokens) AS max_entrada, max(output_tokens) AS max_saida
FROM trevvos_todo.ai_usage WHERE created_at > now() - interval '30 days' GROUP BY model, status;
```

## Fora do escopo

Preço, custo e moeda por chamada e chave de idempotência, previstos no ADR 0003, não são
gravados: o custo é calculável por modelo e tokens, e o app não repete pedidos sozinho.
Rever se houver outro provedor, plano pago ou uso por outro módulo.

## Consequências

- **A migration precisa rodar antes da imagem.** Sem a tabela, a IA e a exclusão de conta falham.
- A imagem anterior funciona com o schema novo, porque a tabela é aditiva.
- O limite de gasto no painel da OpenAI continua necessário como segunda barreira.

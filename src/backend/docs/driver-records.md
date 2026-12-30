# Registros privados do KM One

POST /drivers/me/records/sync usa Bearer da sessão ativa. O motorista vem da sessão.
A autorização para ofertas é independente. Nenhuma linha entra no agregado de mercado.
Não registrar corpos, tokens ou valores em logs. Não conceder a leitura dessas tabelas ao painel coletivo.

Cada ativação explícita cria um UUID v4 por instalação e conta (stream). Todos os pedidos incluem
version 1 e stream. A ação enable registra a autorização. A ação batch recebe seq crescente
e changes com até 50 itens distintos. Uma sequência repetida apenas confirma a anterior.
Cada item tem key em SHA-256 do tipo e ID local, kind, atMs em Unix ms e cents quando conhecido.
Distâncias em metros, tempos em segundos, volume em mL. Valores ausentes continuam nulos.
DELETE usa apenas key e kind. A ação revoke remove os registros dessa ativação
e preserva um marcador para bloquear reenvios atrasados. Excluir o motorista remove também os marcadores.

## Homologação

1. Em banco isolado, aplicar migrations incluindo 20261230150000. Validar permissões do usuário da API em ambas as tabelas. Rodar npm test e npm run test:e2e com a configuração de testes do projeto.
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

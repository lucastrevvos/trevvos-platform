# Protocolo de transferência de missões entre agentes

Aplica-se a qualquer agente de IA (Claude, ChatGPT/Codex ou outro) e a humanos retomando o
trabalho de um agente. Formaliza o que o diagnóstico TREVVOS-AGENTS-001 e o
[ADR 0013](../decisions/0013-multi-agent-operation-and-deca-boundary-end.md) nomearam como
necessidade de operação multiagente.

## Identificação da missão

- Cada missão tem um identificador estável, no formato `<PROJETO>-<ÁREA>-<NÚMERO>`, por exemplo
  `TREVVOS-AGENTS-002` ou `KM-BE-005.8.5` (padrão já usado nos ADRs existentes).
- Toda missão não trivial é rastreada por uma GitHub Issue com esse identificador no título. O
  Pull Request correspondente referencia a Issue (`Closes #N` ou `Refs #N`).
- A branch de trabalho usa o padrão de prefixo já estabelecido no repositório
  (`feat/`, `fix/`, `docs/`, `chore/`) seguido de um slug legível da missão, por exemplo
  `chore/agents-002-governance`.

## Isolamento durante a execução

- Cada missão ativa usa seu próprio `git worktree`, criado a partir da branch base correta e
  verificada como sincronizada com o remoto antes da criação.
- Um agente não modifica a branch, o worktree ou os commits de outra missão em andamento sem
  coordenação explícita registrada na Issue ou no PR correspondente.
- Nenhum agente realiza merge para `main` ou deploy de produção por conta própria; essas ações
  exigem aprovação humana explícita, mesmo quando toda a validação técnica (lint, testes,
  build) foi executada com sucesso.

## Encerramento ou pausa de uma missão

Ao concluir, pausar ou transferir uma missão para outro agente, o agente responsável produz um
relatório de transferência contendo, no mínimo:

1. **Arquivos alterados** — lista de caminhos tocados, com indicação de criação/edição.
2. **Hashes dos commits** — na branch da missão, nunca em `main`.
3. **Decisões tomadas** — incluindo ADRs criados ou superados, e o motivo de cada decisão.
4. **Validações executadas** — comandos rodados (lint, typecheck, teste, build) e seus
   resultados reais; se alguma validação não pôde ser executada, declarar o motivo, o risco
   residual e o comando pendente, conforme a constituição do Spec Kit (Princípio III).
5. **Pendências** — o que ficou fora do escopo, bloqueado ou dependente de decisão humana.
6. **Próximos passos** — ação recomendada para quem retomar a missão, incluindo se o PR está
   pronto para revisão humana, se depende de outra missão, ou se requer decisão do proprietário.

Esse relatório é entregue na descrição do Pull Request (usando o
[template padrão](../../.github/PULL_REQUEST_TEMPLATE.md)) e, quando a missão for pausada antes
de abrir PR, como comentário na Issue correspondente.

## Retomada por outro agente

Antes de continuar uma missão iniciada por outro agente, o agente que a retoma deve:

- Ler a Issue e o PR (ou os comentários mais recentes) para recuperar decisões e pendências já
  registradas, em vez de presumir o estado a partir apenas do código.
- Verificar se a branch da missão está sincronizada com o remoto e se o worktree local
  corresponde à branch esperada antes de executar qualquer comando.
- Não reabrir decisões já registradas em ADR sem justificar explicitamente por que a decisão
  anterior deixou de ser válida, criando um novo ADR quando aplicável.

## Conflitos entre missões simultâneas

- Se duas missões precisarem tocar a mesma área do código ao mesmo tempo, isso deve ser
  explicitado nas respectivas Issues antes do início do trabalho, e uma ordem de integração
  deve ser combinada (qual PR é revisado/mesclado primeiro).
- Divergências de branch de longa duração (como a divergência atual entre `main` e as branches
  de feature, descrita em `docs/operations/main-reconciliation-plan.md`) devem ser tratadas como
  risco conhecido, não como surpresa: todo agente deve verificar contra qual branch está de fato
  comparando o estado do repositório.

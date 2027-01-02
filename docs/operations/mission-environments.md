# Ambiente local isolado por missão

Cada missão pode ter worktree, portas e PostgreSQL 17 próprios. Os motivos e garantias estão no
[ADR 0014](../decisions/0014-disposable-mission-database.md).

Requisitos: Docker com contexto local, Node.js 24 e Git. Use somente dados fictícios.

## Preparar

Na raiz do repositório, em Git Bash ou PowerShell:

```text
git fetch origin
node scripts/mission-env/cli.mjs create TREVVOS-EXEMPLO-001 --branch chore/exemplo-001
```

O comando cria `trevvos-worktrees/trevvos-exemplo-001` ao lado do checkout principal, a partir de
`origin/main`. Use `--base` para partir de outro ponto. Depois, **na worktree criada**:

```text
cd src/backend && npm ci && cd ../..
node scripts/mission-env/cli.mjs up TREVVOS-EXEMPLO-001
node scripts/mission-env/cli.mjs migrate TREVVOS-EXEMPLO-001
node scripts/mission-env/cli.mjs e2e TREVVOS-EXEMPLO-001
```

A missão é informada em todos os comandos, e eles só funcionam na worktree dela. Uma worktree que já
existe também pode usar `up`, desde que não seja o checkout principal.

## Comandos

| Comando | Efeito |
|---|---|
| `create` | Cria worktree e branch. Repetir com os mesmos dados não muda nada |
| `up` | Cria ou inicia o banco. Repetir não recria nem reinicia o container |
| `status` | Verifica o ambiente e mostra as portas |
| `migrate` | Aplica as migrations pendentes |
| `e2e [filtros]` | Roda os testes E2E do backend, todos ou os arquivos filtrados |
| `stop` | Para o banco e preserva os dados |
| `cleanup` | **Não apaga nada.** Imprime os comandos de remoção, que exigem aprovação humana |

## Portas

Cada missão recebe um bloco de dez portas: a primeira é do banco, a segunda é reservada para a API e a
terceira para o frontend. Veja as suas com `status`.

O banco só escuta em `127.0.0.1`. **As portas de API e frontend são apenas reservadas.** Hoje o
`main.ts` do backend escuta em todas as interfaces de rede, então iniciar a API a expõe à rede local.
Por isso o perfil não traz um comando para iniciá-la; corrigir isso exige mudança na aplicação.

## Quando algo é recusado

O perfil para sem alterar nada quando não reconhece o ambiente.

| Mensagem | O que fazer |
|---|---|
| `Docker already has the ...` | Já existe um recurso com esse nome: o estado local foi perdido, a missão existe em outra worktree ou ele é de outro projeto. Confirme de quem é antes de remover |
| `Port ... is used by another process` | Libere a porta e repita |
| `Another "up" holds ...` | Aguarde. Se nenhum `up` estiver rodando, remova a pasta vazia indicada |
| `... with src/backend/.env present` | Use uma worktree sem `.env`. Nunca copie o de outra |
| `The volume/network/container does not match ...` | Não force. O recurso não é o que esta missão criou |
| `Remove PostgreSQL variables ...` | Remova as variáveis `PG*` da sessão do terminal e repita |
| `The effective ..._timeout is not ...` | Rode `up` de novo: ele restaura os limites do banco da missão |

## Transferência

No [relatório de transferência](agent-mission-handoff.md), informe a missão, a worktree, as portas e se
o banco ficou parado. Não copie `.mission/state.json`: ele contém as senhas locais.

## Testes do perfil

```text
node --test scripts/mission-env/mission-env.test.mjs
```

São testes offline, sem Docker nem banco. Ainda não rodam no CI.

Ensaios de 01/01/2027 no Windows, com missões simultâneas em clones descartáveis:

- `up` e `migrate` em paralelo, com 21 migrations em cada banco.
- Dados de uma missão invisíveis na outra, e credenciais recusadas entre elas.
- Timeouts medidos: 15,0 s, 5,1 s e 30,0 s.
- Volume, rede e container de outro dono recusados. Um volume alheio com dados ficou idêntico em
  arquivos, labels e data de criação.
- Limites zerados no database recusados, com e sem `PGOPTIONS`, antes de qualquer migration.
- Recusas confirmadas: estado adulterado ou perdido, missão errada, porta ocupada e container parado.
- Duas missões com o mesmo bloco preferido, iniciadas ao mesmo tempo, receberam portas diferentes.
- Guard Neon e perfil de CI continuaram recusando o banco local.

## Instabilidade conhecida do E2E no Windows

Às vezes um processo do Vitest termina sozinho com `Worker exited unexpectedly`, e o comando sai com
código 1. Quando capturado, o código do processo foi `3221226505` (`0xC0000409`, aborto nativo).

| Execuções completas de 108 testes | Com queda |
|---|---|
| Perfil atual, duas suítes simultâneas | 4 de 14 |
| Perfil anterior às correções, duas suítes simultâneas | 4 de 14 |
| Perfil atual, uma suíte por vez | 2 de 6 |

Nenhuma asserção falhou em nenhuma delas. A causa não foi identificada. A frequência igual nos dois
perfis indica que as correções não a introduziram, e a queda em sequência descarta a simultaneidade
como condição necessária.

Como proceder:

- Uma execução com queda **não vale como aprovada**: o arquivo interrompido perde seus resultados.
- Repita a suíte completa e registre todas as tentativas, não só a que passou.
- Uma asserção que falhe é outro problema. Não a atribua a esta instabilidade.

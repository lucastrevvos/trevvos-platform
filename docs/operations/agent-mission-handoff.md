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
  verificada como sincronizada com o remoto antes da criação. Antes de criar um worktree,
  confirme que a branch base existe e está sincronizada com a origem (`git fetch` +
  comparação), e que você está na raiz correta do repositório — checkouts aninhados já
  ocorreram neste repositório (ver TREVVOS-AGENTS-001). Exemplo para iniciar uma missão nova:

  ```text
  git fetch origin
  git worktree add -b chore/<slug-da-missao> ../trevvos-platform-<slug-da-missao> origin/<branch-base>
  ```

- Um `git worktree` isola apenas a árvore de arquivos e o índice do Git. **Ele não isola banco
  de dados, portas locais, credenciais ou outros recursos externos.** Dois agentes em worktrees
  diferentes ainda podem colidir se apontarem para o mesmo banco de testes, a mesma porta de
  dev server, ou o mesmo recurso Azure. O relatório de transferência (abaixo) deve declarar
  explicitamente quais recursos externos a missão usou, para que a próxima missão simultânea
  evite o mesmo recurso ou coordene o uso.
- Um agente não modifica a branch, o worktree ou os commits de outra missão em andamento sem
  coordenação explícita registrada na Issue ou no PR correspondente.
- Siga a autorização permanente de Git do [ADR 0015](../decisions/0015-routine-git-autonomy.md):
  operações rotineiras, CI e previews não produtivos previstos não exigem aprovação a cada
  comando. Merge por PR exige revisão proporcional ao risco, CI aplicável aprovado no HEAD
  atual, base verificada e ausência de bloqueios.
- Antes de push/PR/merge, confira gatilhos e destinos reais de publicação. Deploy produtivo
  direto/indireto, deploy manual ou em ambiente compartilhado, operações destrutivas, mudanças
  de infraestrutura/permissões e ativação de integrações externas exigem autorização específica.
  Atualmente a Vercel publica produção ao atualizar `main`, inclusive em mudanças documentais;
  não faça merge sem a aprovação desse efeito. Em caso de dúvida, pause.
- Migrations e alterações em banco compartilhado/produção exigem autorização específica;
  seguir as restrições de [desenvolvimento local](local-development.md).

## Encerramento ou pausa de uma missão

Ao concluir, pausar ou transferir uma missão para outro agente, o agente responsável produz um
relatório de transferência contendo, no mínimo:

1. **Responsável atual e estado da missão** — agente ou humano responsável; estado: em execução, pausada, bloqueada, em revisão, concluída.
2. **Base e HEAD** — branch e SHA da base, branch da missão, SHA atual local, último SHA publicado
   no remoto (ou indicação de que não foi publicado), identificação da worktree e, se houver
   trabalho não commitado, lista desses arquivos (nunca o conteúdo de segredos).
3. **Arquivos alterados** — lista de caminhos tocados, com indicação de criação/edição.
4. **Hashes dos commits** — na branch da missão, nunca em `main`.
5. **Decisões tomadas** — incluindo ADRs criados ou superados, e o motivo de cada decisão.
6. **Validações executadas** — comandos rodados (lint, typecheck, teste, build) e seus
   resultados reais; se alguma validação não pôde ser executada, declarar o motivo, o risco
   residual e o comando pendente, conforme a constituição do Spec Kit (Princípio III).
7. **Recursos externos em uso** — bancos de teste, portas, ambientes ou outros recursos
   compartilhados tocados pela missão, para que missões simultâneas não colidam (ver seção
   acima sobre limites do isolamento por `git worktree`).
8. **Pendências** — o que ficou fora do escopo, bloqueado ou dependente de decisão humana.
9. **Próximos passos e comandos pendentes** — ação recomendada para quem retomar a missão,
   incluindo comandos/checks ainda não executados, se o PR está pronto para revisão humana, se
   depende de outra missão, ou se requer decisão do proprietário. Instrução explícita de como
   retomar (branch, worktree, SHA de partida).

Esse relatório é entregue na descrição do Pull Request (usando o
[template padrão](../../.github/PULL_REQUEST_TEMPLATE.md)) ou, antes de abrir PR, na Issue. Sempre
mantenha na Issue um checkpoint atual (ou link inequívoco ao checkpoint/PR vigente), incluindo
quando houver transferência ou interrupção. Preserve o histórico; um checkpoint novo atualiza o
estado anterior. Use um formato compacto como este, com links em vez de duplicar evidências:

```markdown
Missão / Issue: ...
Responsável / estado: ...
Base / branch / HEAD local / HEAD remoto: ...
Worktree: identificador relativo ou nome; acesso local/remoto; clean ou arquivos pendentes
Mudanças / decisões: ... (PR, commits, ADRs)
Validações / limites: ... (resultados reais e pendências)
Recursos: portas/projeto/banco de ensaio; parado/ativo; sem credenciais
Próximo passo / bloqueio / autorizações: ...
```

O checkpoint público não inclui segredos, URLs com credenciais, dados reais, caminhos pessoais
absolutos ou conteúdo de `.env`/`.mission/state.json`. Se a informação estiver somente no ambiente
local, diga isso. Para recursos de missão isolados, consulte o [runbook](mission-environments.md).

## Retomada por outro agente

O usuário pode pedir apenas **“retome a missão <ID>”** ou **“retome a Issue #N”**.
O GitHub é o registro compartilhado; a memória das conversas e o checkout de um agente não são
automaticamente acessíveis ao outro.

1. Leia o contrato `AGENTS.md`, a constituição e a Issue correspondente ao ID exato. Se houver
   várias correspondências, ou se não existir uma Issue para trabalho não trivial, esclareça antes
   de editar. Leia o último checkpoint aplicável, os comentários de decisão posteriores e o PR
   vinculado (inclusive estado, base e HEAD atuais). Um comentário antigo pode estar desatualizado.
2. Identifique o responsável atual, o estado da missão, os limites autorizados e a próxima ação.
   Se outro agente ainda estiver executando, espere ou coordene a transferência explicitamente na
   Issue; uma branch/worktree não pode ter dois executores não coordenados.
3. Para executar localmente, use `git worktree list`, `git status --short --branch`,
   `git rev-parse HEAD` e `git fetch origin` (quando há acesso ao remoto). Confirme a worktree,
   branch, SHA e divergência da base/remoto antes de editar. Preserve arquivos não commitados;
   não faça reset, checkout destrutivo, merge, rebase ou publicação para “corrigir” divergência.
   Se não houver checkout, prepare uma worktree exclusiva conforme o runbook quando autorizado.
4. Se o HEAD estiver publicado, um agente remoto pode recuperar o código pelo SHA. Se existir
   commit somente local ou alteração não commitada, o próximo executor precisa de acesso à
   worktree correta ou de publicação coberta pela autorização Git vigente, após conferir
   escopo, ownership e gatilhos. Não invente acesso, não force
   push e não copie arquivos de ambiente. Revisão remota de um checkpoint não é revisão do código
   local que ele descreve.
5. Registre a transferência na Issue (responsável, estado e SHA efetivamente verificado) antes de
   iniciar implementação. Indique em uma frase o próximo passo e a validação planejada; preserve
   as autorizações já concedidas somente no escopo original. Se a missão estiver concluída,
   bloqueada ou aguardando decisão, informe isso em vez de reiniciá-la por conta própria.
6. Não reabra decisões já registradas em ADR sem justificar a mudança e seguir a governança.

## Revisão proporcional ao risco e uso eficiente de créditos

A constituição exige validação de toda saída de IA. Isso não significa executar duas IAs em
toda tarefa; adote a revisão mínima suficiente para o risco real, não para o tamanho do diff.

| Risco | Exemplos | Validação e revisão |
|---|---|---|
| Baixo | Texto, documentação rotineira, ajustes visuais sem comportamento | Um agente; conferir diff, conteúdo e testes aplicáveis |
| Médio | Endpoint, regra de negócio, refatoração localizada | Um agente; testes direcionados e revisão pontual se complexidade ou evidência exigir |
| Alto | Autenticação, autorização, dados, pagamentos, migrations, controles de isolamento | Revisão independente direcionada além das validações aplicáveis |
| Crítico | Alterações sensíveis em produção, permissões privilegiadas, operações destrutivas | Revisão independente e autorização humana específica antes da operação |

Se houver dúvida no risco, conflito com ADR, falha ou resultado inconclusivo, eleve a revisão.
Requisitos mais estritos da constituição, ADRs e instruções do proprietário prevalecem.
A revisão independente pode ser feita por outro agente ou humano; não exige consumir créditos
de dois agentes quando uma revisão humana adequada já satisfaz o requisito.

- Um executor por missão, salvo divisão explícita em atividades independentes e worktrees próprias.
- Consulte primeiro Issue/checkpoint/ADR; leia os arquivos relevantes, não o repositório inteiro
  por padrão. Referencie evidências existentes em vez de repetir relatórios extensos.
- Em uma correção após revisão, revise o diff desde o SHA revisado e as regressões pertinentes;
  não repita suites ou auditorias completas sem motivo técnico. Se o risco do novo diff mudar,
  amplie a validação apenas na medida necessária.
- Validações automatizadas não são substituídas por uma opinião de IA; falha/queda não conta
  como aprovação. Não omita testes aplicáveis por economia. Documente validação não executada,
  risco residual e comando pendente; aceite de risco duradouro exige aprovação humana.
- Ao atingir limite de custo/créditos ou receber interrupção, deixe checkpoint e pause; não
  recomece toda a análise com outro agente, nem suponha transferência automática. O proprietário
  ou futuro orquestrador atribui o próximo executor. Não há fallback automático nesta fase.

## Conflitos entre missões simultâneas

- Se duas missões precisarem tocar a mesma área do código ao mesmo tempo, isso deve ser
  explicitado nas respectivas Issues antes do início do trabalho, e uma ordem de integração
  deve ser combinada (qual PR é revisado/mesclado primeiro).
- Divergências de branch de longa duração (como a divergência atual entre `main` e as branches
  de feature, descrita em `docs/operations/main-reconciliation-plan.md`) devem ser tratadas como
  risco conhecido, não como surpresa: todo agente deve verificar contra qual branch está de fato
  comparando o estado do repositório.

# ADR 0015 — Autonomia para operações Git rotineiras

## Estado

Aceito por instrução expressa do proprietário em 01/01/2027 (horário do Brasil).
Registro: [Issue #60 — decisão do proprietário](https://github.com/lucastrevvos/trevvos-platform/issues/60#issuecomment-8295500655).
Este ADR supera parcialmente o item 5 do [ADR 0013](0013-multi-agent-operation-and-deca-boundary-end.md);
o texto histórico permanece intacto. A constituição do Spec Kit e os demais requisitos permanecem válidos.

## Decisão

1. Autorizar permanentemente, no escopo de cada missão aprovada, fetch/pull seguro, criação
   de branches/worktrees exclusivas, commits, push não destrutivo e abertura/atualização de
   PRs. CI e previews automáticos não produtivos previstos são cobertos pela delegação.
2. Autorizar merge por PR sem pedir confirmação por comando, desde que haja revisão proporcional
   ao risco (independente para risco alto/crítico), CI aplicável aprovado para o HEAD atual,
   base/divergência revalidadas, bloqueios resolvidos e nenhum efeito que requeira aprovação
   específica sem autorização registrada. Se o CI não se aplicar pelos filtros de paths,
   documentar a justificativa e as verificações efetivas. Ausência de check não é aprovação.
3. Exigir autorização específica para operações destrutivas (inclusive force push, exclusão de
   branches/worktrees/recursos e limpeza de dados), deploy de produção direto ou indireto,
   deploy manual ou de ambiente compartilhado (inclusive DEV), migrations compartilhadas,
   alterações de infraestrutura/permissões e ativação de integrações externas. A autorização
   de uma operação Git não é autorização desses efeitos.
4. Antes de push, PR ou merge, conferir workflows, filtros, condições, integrações externas e
   destinos de publicação pertinentes ao diff e à branch. Se houver destino/efeito incerto,
   interromper antes da ação. Registrar autorização específica na Issue/PR, vinculada ao
   escopo e ao SHA avaliado.
5. Preservar proteções da main, a constituição, ADRs de produto/arquitetura, limites de escopo,
   isolamento por missão e checkpoints. Restrições específicas de uma missão continuam
   válidas até decisão expressa que as altere. Não usar esta delegação para contornar permissões
   locais ou técnicas, apagar recursos, alterar workflows/proteções para evitar gates ou
   publicar segredos/dados reais.

## Evidência operacional (base `947b8be`)

O [ruleset Protect main](https://github.com/lucastrevvos/trevvos-platform/rules/31059558)
está ativo, exige PR e veta force push e exclusão, sem atores de bypass. Não exige aprovador
nem status checks; revisão e CI são gates de processo, não garantias impostas pelo ruleset.

| Workflow | Efeito verificado no YAML |
|---|---|
| Backend CI | Push main/feat e PR para main por paths; validação e PostgreSQL 17 descartável |
| Backend Migration CI | Push main e PR por paths; aplicar/reverter a última/reaplicar em banco descartável |
| Commerce Web CI | Push main e PR por paths; validação e navegador com banco descartável |
| KM One Admin CI | Push main e PR por paths; validação |
| Deploy KM One Landing / Deploy Trevvos Web | PR por paths cria/fecha preview; push main por paths publica; dispatch também permitido |
| Backend Deploy | Apenas dispatch; main publica imagem e faz deploy Azure DEV; branches Flow listadas só publicam imagem. Sem environment de aprovação no job deploy |
| KM One Admin DEV | PR por paths valida; push main por paths ou dispatch em main publica imagem e faz deploy DEV |
| KM One Admin HTTPS | Dispatch em main verifica HTTPS/login em DEV ou PROD; não faz deploy |

Além dos nove workflows, a integração Vercel é independente dos filtros de paths dos CIs:
[o merge documental #64](https://vercel.com/lucas-amarals-projects-0c402e63/trevvos-platform/8cxooqMrvDovuKQ8FSZu7ohhoVcg)
teve target production e estado READY no SHA da base. O
[preview da TC-007](https://vercel.com/lucas-amarals-projects-0c402e63/trevvos-platform/AjJ9rahPbCim6bNsYkAZdKF9wSKh)
teve target não produtivo e estado READY. Portanto, na configuração verificada,
**merge em main exige autorização específica para o deploy produtivo resultante**, inclusive
quando o diff é documental. Revalidar a configuração antes de agir; não desativar deploys
ou alterar infraestrutura para evitar a aprovação.

## Consequências

Menos interrupções para Git cotidiano, sem reduzir os controles de revisão/CI ou operação
sensível. `AGENTS.md`, protocolo de handoff e template de PR refletem esta decisão.
Configurações locais dos agentes podem ainda exigir confirmações; seu alinhamento e revisão
são tarefas locais separadas, sem relaxar permissões sensíveis. Nenhum workflow, ruleset,
infraestrutura ou configuração Vercel é alterado por este ADR.

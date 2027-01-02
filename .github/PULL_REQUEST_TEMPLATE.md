## Missão

<!-- Identificador da missão (ex.: TREVVOS-AGENTS-002) e link para a Issue correspondente. -->

<!--
Use "Refs #N" enquanto a branch base deste PR não for a branch padrão do repositório
(hoje main). O GitHub só fecha a Issue automaticamente com "Closes #N" quando o PR é mesclado
na branch padrão; em PRs para outra branch de feature, "Closes #N" não fecha nada e pode levar
a crer que a Issue foi resolvida quando não foi. Troque para "Closes #N" apenas no PR que de
fato mescla para a branch padrão.
-->

Refs #

**Base:** `<branch-base>` em `<sha-no-momento-da-abertura>`
**Head:** `<branch-da-missão>` em `<sha-do-último-commit>`

## Resumo

<!-- O que mudou e por quê, em poucas frases. Não repita o diff. -->

## Critérios de aceite

<!-- Liste os critérios que definem "pronto" para esta mudança, verificados um a um. -->

- [ ]
- [ ]

## Validações executadas

<!--
Liste os comandos realmente executados e o resultado real (passou/falhou), conforme a
constituição do Spec Kit (Princípio III — Evidence Before Completion). Se alguma validação não
pôde ser executada, declare o motivo, o risco residual e o comando pendente — não declare uma
validação como feita se não foi.

A lista abaixo é um ponto de partida para mudanças de código em um app Node/npm; apague ou
troque os itens que não se aplicam (ex.: PRs só de documentação não têm lint/build de código, e
devem descrever a verificação manual feita em vez disso).
-->

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run test:e2e` (quando aplicável)
- [ ] `npm run build`
- [ ] Verificação manual de documentação (quais arquivos, contra qual evidência)

## Riscos

<!-- Riscos técnicos, de produto ou de segurança introduzidos ou mitigados por esta mudança.
Inclua impacto em autenticação, autorização, ledger de IA, fundo comunitário ou limites de
módulo, se houver — essas áreas exigem ADR conforme AGENTS.md. -->

## Gatilhos de CI/CD e preview

<!--
Publicar esta branch ou abrir/atualizar este PR pode disparar workflows automaticamente (ex.:
preview da Vercel, CI de backend). Liste o que você verificou que dispara a partir deste push/PR
antes de publicá-lo. Diferencie CI, preview não produtivo, publicação de imagem e deploy real;
verifique também os efeitos de merge e registre o destino, o SHA e a aprovação específica
quando necessária. Veja o ADR 0015.
-->

## Instruções de continuidade

<!--
Para o próximo agente ou humano que retomar este trabalho (ver
docs/operations/agent-mission-handoff.md): checkpoint ou link na Issue, responsável e estado,
base/branch/HEAD (local e publicado), worktree, validações, recursos sem segredos e próximo passo.
Indique o nível de risco, revisão necessária/realizada, bloqueios e decisões humanas pendentes. Inclua se este PR depende de
outro ou afeta o plano de reconciliação de main — reverifique os números desse plano antes de
citá-los, eles mudam a cada push.
-->

## Autorização Git e gate de publicação

- [ ] Push/PR cobertos pela autonomia Git do ADR 0015; gatilhos e destinos conferidos.
- [ ] Revisão proporcional ao risco e CI aplicável aprovados para o HEAD a mesclar; base
      revalidada, sem bloqueios ou regressões.
- [ ] Merge não aciona deploy que exija autorização específica, ou a aprovação humana desse
      efeito está registrada (link, escopo e data abaixo).

<!-- Marque apenas o que foi verificado. Se CI não se aplica pelos filtros de caminhos,
registre a justificativa e as verificações executadas. Se o merge aciona produção (inclusive
Vercel automática), deploy manual/compartilhado ou outro efeito sensível, não mescle até
obter autorização específica. Autonomia Git não autoriza esses efeitos. -->

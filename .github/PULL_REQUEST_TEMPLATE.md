## Missão

<!-- Identificador da missão (ex.: TREVVOS-AGENTS-002) e link para a Issue correspondente. -->

Closes #

## Resumo

<!-- O que mudou e por quê, em poucas frases. Não repita o diff. -->

## Critérios de aceite

<!-- Liste os critérios que definem "pronto" para esta mudança, verificados um a um. -->

- [ ]
- [ ]

## Testes executados

<!--
Liste os comandos realmente executados e o resultado real (passou/falhou), conforme a
constituição do Spec Kit (Princípio III — Evidence Before Completion). Se alguma validação não
pôde ser executada, declare o motivo, o risco residual e o comando pendente — não declare uma
validação como feita se não foi.
-->

- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run test:e2e` (quando aplicável)
- [ ] `npm run build`

## Riscos

<!-- Riscos técnicos, de produto ou de segurança introduzidos ou mitigados por esta mudança.
Inclua impacto em autenticação, autorização, ledger de IA, fundo comunitário ou limites de
módulo, se houver — essas áreas exigem ADR conforme AGENTS.md. -->

## Instruções de continuidade

<!--
Para o próximo agente ou humano que retomar este trabalho (ver
docs/operations/agent-mission-handoff.md): o que ficou pendente, o que está bloqueado, e o que
precisa de decisão humana antes de prosseguir. Inclua se este PR depende de outro ou se afeta o
plano de reconciliação de main.
-->

## Aprovação de deploy

- [ ] Esta mudança **não** requer deploy em produção, ou
- [ ] Esta mudança requer deploy em produção e foi explicitamente aprovada por um humano (nome/data abaixo)

<!-- Nenhum agente deve mesclar para main ou disparar deploy sem essa aprovação explícita. -->

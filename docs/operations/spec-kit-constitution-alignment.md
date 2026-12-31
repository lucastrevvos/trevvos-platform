# Alinhamento entre a constituição do Spec Kit e o AGENTS.md

Este documento identifica conflitos e lacunas entre
[`.specify/memory/constitution.md`](../../.specify/memory/constitution.md) (v1.0.0, ratificada
em 13/08/2026, nunca emendada) e o estado real do repositório e de `AGENTS.md`, levantados na
missão TREVVOS-AGENTS-002. Ele **não modifica a constituição** — emendas exigem aprovação
humana explícita e um Sync Impact Report, conforme a própria seção "Governance" dela. O objetivo
aqui é propor a resolução para decisão humana futura.

## 1. Especificação antes da implementação (Princípio IX) vs. prática real

A constituição exige que funcionalidades significativas comecem por uma especificação aprovada
(`specify → plan → tasks → implement`). O Spec Kit está instalado (`.specify/`,
`.agents/skills/speckit-*`), mas `specs/` contém apenas `001-public-homepage` (agosto de 2026).
Toda a entrega de Identity V1, Commerce (TC-001 a TC-006) e as atualizações do KM One
posteriores foram documentadas por ADR e mensagens de commit, não pelo fluxo Spec Kit completo.

**Não há contradição literal** — a constituição permite "mudanças pequenas de manutenção" sem
especificação completa quando não alteram comportamento de produto, arquitetura ou limites de
módulo, e vários desses commits não se enquadram nessa exceção. Isso é uma lacuna de aderência,
não um conflito de regras.

**Proposta para decisão humana:** escolher entre (a) retomar o fluxo Spec Kit para features de
produto novas a partir de agora, tratando ADR como complementar e não substituto da
especificação; ou (b) emendar o Princípio IX para reconhecer ADR + Issue como especificação
leve equivalente em um monorepo brownfield já maduro, documentando a mudança como emenda MINOR
com Sync Impact Report.

## 2. Ausência de menção à operação multiagente na constituição

A constituição é anterior a toda a discussão de operação multiagente (ADR 0013) e não menciona
GitHub Issues, Pull Requests, `git worktree` ou protocolo de transferência de missões. Isso não
é um conflito — a constituição simplesmente não trata do assunto — mas deixa o AGENTS.md como
única fonte dessas regras, o que é frágil: a seção "Governance" da constituição diz que
`AGENTS.md` "MUST NOT weaken or contradict" a constituição, mas não há nada na constituição para
um agente verificar essa aderência especificamente quanto a colaboração multiagente.

**Proposta para decisão humana:** emendar a constituição com uma seção ou princípio curto
("Agent Collaboration Protocol") que reconheça formalmente Issues/PRs, `git worktree` e o
protocolo de transferência de missões como parte do fluxo de desenvolvimento, dando a essas
regras a mesma força que as demais seções de "Development Workflow". Até essa emenda, essas
regras existem apenas em `AGENTS.md` e nos documentos operacionais referenciados por ele.

## 3. Arquitetura humana (Princípio IV) e o histórico ADR 0008/0009/0011/0012

O Princípio IV exige ADR para mudanças arquiteturais significativas, antes ou como parte da
mudança. O histórico real mostra o oposto na prática: o backend NestJS foi construído e só
documentado retroativamente pelos ADRs 0011/0012, e a restrição que isso deveria ter respeitado
(ADR 0008/0009) só foi formalmente revogada pelo ADR 0013 nesta missão — depois do fato, não
antes. Isso é consistente com o texto do próprio ADR 0011 ("registra a implementação existente,
sem modificar regras"), mas é uma divergência real entre o texto do Princípio IV ("before or as
part of the change") e a prática observada.

**Proposta para decisão humana:** nenhuma mudança na constituição é estritamente necessária —
o princípio já está correto; o problema foi de execução, não de regra. Recomenda-se apenas que
missões futuras tratem a criação do ADR como parte do Definition of Done antes de declarar a
missão concluída, não como documentação a posteriori. O ADR 0013 desta missão segue essa
recomendação.

## 4. Simplicidade antes de abstração (Princípio V) vs. remoto `trevvos-api` e checkout aninhado

O diagnóstico TREVVOS-AGENTS-001 identificou um remote `trevvos-api` configurado (sem ADR) e um
checkout git aninhado dentro do próprio repositório. O Princípio V proíbe repositórios/serviços
adicionais sem necessidade real comprovada. Não há evidência de uso ativo do remote
`trevvos-api` além de sua configuração, e o checkout aninhado parece acidental.

**Proposta para decisão humana:** nenhuma mudança de código foi feita nesta missão (fora de
escopo). Recomenda-se que o proprietário confirme a intenção do remote `trevvos-api` — se for
uma intenção real de separar o backend em repositório próprio, isso exige um ADR explícito antes
de qualquer push para esse remote, por exigência do próprio Princípio V e do item do AGENTS.md
que determina "preserve o monólito modular em um único repositório". Se não for intencional,
pode ser removido em missão futura (não realizado aqui, por restrição de não executar operações
destrutivas nesta missão).

## Resumo

Nenhum conflito encontrado invalida o AGENTS.md atualizado nesta missão nem o ADR 0013: ambos
são consistentes com a constituição no texto literal. As lacunas identificadas (itens 1 e 2) são
candidatas a emenda formal da constituição, mas essa emenda não foi feita aqui — requer
aprovação humana explícita, como a própria constituição exige.

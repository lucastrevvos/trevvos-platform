# Integrações do Spec Kit: Codex e Claude Code

O Spec Kit está instalado para os dois agentes, na mesma versão (`0.16.2`). O Codex continua
sendo a integração padrão.

| | Codex | Claude Code |
|---|---|---|
| Skills | `.agents/skills/speckit-*` | `.claude/skills/speckit-*` |
| Manifesto | `.specify/integrations/codex.manifest.json` | `.specify/integrations/claude.manifest.json` |
| Invocação | `$speckit-plan` | `/speckit-plan` |

As dez skills são `analyze`, `checklist`, `clarify`, `constitution`, `converge`, `implement`,
`plan`, `specify`, `tasks` e `taskstoissues`, todas com o prefixo `speckit-`.

Constituição, templates e scripts ficam em `.specify/` e são compartilhados. As skills são
geradas pela ferramenta oficial: **não as edite à mão**. Regras do projeto pertencem ao
`AGENTS.md` ou à constituição.

## Verificação

Na raiz do repositório, com Node.js, sem instalar dependências e sem acessar a rede:

```text
node scripts/check-speckit-skills.mjs
node --test scripts/check-speckit-skills.test.mjs
```

O primeiro comando só lê arquivos e termina com código 1 se encontrar:

- skill ausente, a mais ou fora do manifesto, ou arquivo extra na pasta de uma skill;
- skill, template ou script diferente do hash oficial registrado no manifesto;
- versões diferentes entre as integrações;
- instruções diferentes entre os agentes. Só são aceitas as diferenças oficiais: o prefixo de
  invocação e os campos `argument-hint`, `user-invocable` e `disable-model-invocation` do Claude.

Os manifestos ficam no próprio repositório. Uma alteração idêntica nas duas skills, acompanhada de
novos hashes nos dois manifestos, não é detectada: revise no PR qualquer mudança em manifesto.

O segundo testa o próprio verificador em cópias temporárias. A verificação ainda não roda no CI:
execute-a ao alterar `.specify/`, `.agents/skills/` ou `.claude/skills/`.

## Como atualizar

Uma atualização muda o processo de trabalho dos agentes. Faça em missão própria, com Issue e
revisão humana, e atualize sempre os dois agentes juntos.

1. Leia as notas da versão desejada em <https://github.com/github/spec-kit/releases>.
2. Em uma worktree limpa, confirme que `specify integration status` responde `OK`.
3. Rode a versão escolhida sem trocar a instalada na máquina:

   ```text
   uvx --from "git+https://github.com/github/spec-kit.git@<versão>" specify integration upgrade codex
   uvx --from "git+https://github.com/github/spec-kit.git@<versão>" specify integration upgrade claude
   ```

4. Revise todo o `git diff`, inclusive `.specify/templates/` e `.specify/scripts/`. O comando
   atualiza esses arquivos compartilhados mesmo sem `--force`.
5. Confirme que `git diff -- .specify/memory/constitution.md` está vazio. Mudar a constituição
   exige o processo de emenda descrito nela.
6. Rode as duas verificações acima. Se a nova versão adicionar ou remover skills, a verificação
   falha de propósito: decida se aceita a mudança e só então ajuste `SKILLS` em
   `scripts/check-speckit-skills.mjs`, o teste da quantidade e este documento.
7. Abra uma sessão nova em cada agente e confirme que as skills aparecem.

Não use `--force` para contornar um aviso de arquivo modificado sem antes ler a diferença: ele
sobrescreve alterações locais.

**Ensaio de 01/01/2027, em clone descartável:** a atualização de `0.16.2` para `v1.5.1` preservou
a constituição, mas removeu `speckit-taskstoissues` e alterou templates, scripts e outras skills.
Por isso a versão foi mantida nesta missão.

## Finais de linha no Windows

Os manifestos guardam hashes de arquivos com LF. Com `core.autocrlf=true`, o checkout em CRLF
fazia o Spec Kit apontar arquivos intactos como modificados e recusar a atualização. O
`.gitattributes` agora fixa LF nesses caminhos.

Checkouts anteriores a essa regra podem continuar em CRLF. Sem alterações pendentes nesses
caminhos, normalize-os no Git Bash:

```text
git ls-files -z .specify .agents/skills .claude/skills | xargs -0 sed -i 's/\r$//'
```

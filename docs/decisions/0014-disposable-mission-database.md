# ADR 0014 — PostgreSQL local descartável por missão

## Estado

Aceito em 01/01/2027 por [decisão expressa do proprietário](https://github.com/lucastrevvos/trevvos-platform/issues/60#issuecomment-8294358154), na missão
TREVVOS-AGENTS-003, fase 3.

**Ressalva:** o aceite cobre o isolamento, não a estabilidade do E2E no Windows. Um processo do Vitest
às vezes aborta, por causa ainda desconhecida ([Issue #62](https://github.com/lucastrevvos/trevvos-platform/issues/62)). O proprietário aceitou esse risco
residual. Execuções interrompidas não contam como aprovadas, e a ressalva não dispensa testes nem
autoriza publicação em produção.

Base técnica: a [primeira revisão independente](https://github.com/lucastrevvos/trevvos-platform/issues/60#issuecomment-8293333823) pediu prova de propriedade
dos recursos e verificação da origem dos timeouts. A [revisão incremental](https://github.com/lucastrevvos/trevvos-platform/issues/60#issuecomment-8294319633)
do commit `a6a10fc` considerou os dois pontos resolvidos.

Complementa o [ADR 0010](0010-isolated-test-database-and-postgresql-limits.md) e não o substitui.

## Contexto

Um `git worktree` isola arquivos, mas não banco nem portas. Hoje os testes E2E locais dependem de um
único banco Neon de testes, que duas missões simultâneas compartilhariam. O guard do ADR 0010 recusa
qualquer destino local, e o perfil de CI só funciona no GitHub Actions. Afrouxar um dos dois
enfraqueceria a proteção existente.

## Decisão

1. Criar um perfil separado e opcional em `scripts/mission-env/`. O guard Neon, o perfil de CI e os
   comandos `npm` existentes não mudam, nem seu comportamento padrão.
2. Cada missão tem worktree, branch, projeto Compose, container, rede, volume, credenciais e um bloco
   de portas próprios. A imagem é `postgres:17`, a mesma do CI.
3. O perfil **não aceita URL**. O destino é montado a partir de `.mission/state.json`, sempre em
   `127.0.0.1`. Esse arquivo é gerado localmente, ignorado pelo Git e validado por completo: campo
   desconhecido, outra missão, outra worktree ou porta fora da faixa interrompem a operação.
4. Antes de qualquer migration ou teste E2E, o guard confirma, nesta ordem:
   - que não há variáveis `PG*` no ambiente, porque o driver as lê mesmo quando recebe uma URL;
   - que o contexto do Docker é local; os comandos seguintes ficam presos a esse endereço;
   - que volume, rede e container pertencem à missão (item 5), e que o container usa exatamente esse
     volume, essa rede, a imagem e a porta esperadas;
   - por conexão TCP, que database, role e versão são os esperados e que o identificador aleatório da
     missão está gravado no próprio banco;
   - que os timeouts do ADR 0010 estão em vigor e que o PostgreSQL informa o database como origem
     deles, e não a sessão.
5. **Nome não prova propriedade.** Volume, rede e container levam o identificador aleatório da missão
   em um label. O perfil procura colisões por nome exato e por label. Sem estado local, qualquer
   recurso encontrado interrompe o `up`. Com estado, só é reutilizado o que tiver o identificador.
   A conferência se repete depois da criação e antes de iniciar o PostgreSQL, porque o Docker devolve
   sem erro um volume que já existe. Por isso volume e rede são criados pelo perfil, e não pelo
   Compose, que os reutilizaria só pelo nome. Um banco sem marcador só é completado dentro de um
   volume com propriedade comprovada.
6. A role da aplicação é dona do database, mas não é superusuária. Os timeouts de 15 s, 5 s e 30 s são
   definidos no database, como o ADR 0010 determina.
7. Processos filhos recebem só variáveis de sistema e as do perfil. Variáveis de banco, `PG*`,
   `DOCKER_HOST` e chaves de serviços não são repassadas. O E2E também recusa `src/backend/.env`.
8. As portas saem de 200 blocos entre 21000 e 22999, abaixo das faixas dinâmicas do Windows. A escolha
   é feita sob uma trava do clone e respeita missões paradas. Uma porta já atribuída nunca é trocada
   automaticamente.
9. Não há comando que apague dados. `cleanup` só imprime os comandos, que passam pela aprovação humana
   já exigida para operações destrutivas.

## Consequências

- Missões simultâneas rodam migrations e E2E sem tocar no Neon nem uma na outra.
- O Docker passa a ser necessário para este perfil. O fluxo com Neon continua disponível.
- O banco local não reproduz TLS, pooler, latência nem permissões do Neon. Passar aqui não substitui a
  validação do ADR 0010 antes de um deployment.
- O estado local guarda senhas descartáveis em texto. Elas só abrem um banco de testes em loopback.
  O perfil previne acidentes; não é barreira contra outro processo do mesmo usuário.
- `postgres:17` é uma tag móvel, como no CI. Uma imagem nova só é usada em missões novas.

## Alternativas descartadas

- **Aceitar `localhost` no guard Neon:** enfraquece a regra que protege os bancos remotos.
- **Um PostgreSQL local compartilhado, com um database por missão:** versão, role administrativa e
  reinícios continuariam compartilhados.
- **Testcontainers:** adicionaria dependência e não cobriria worktree, portas e reuso entre sessões.

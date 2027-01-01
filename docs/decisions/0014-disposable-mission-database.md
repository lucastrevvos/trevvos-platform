# ADR 0014 — PostgreSQL local descartável por missão

## Estado

Proposto em 01/01/2027 na missão TREVVOS-AGENTS-003, fase 3. O proprietário aprovou a direção
(PostgreSQL 17 em Docker por missão) na Issue #60. O desenho abaixo aguarda revisão independente.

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
   - que o contexto do Docker é local;
   - que há um único container do projeto, com identificador, imagem, volume e porta esperados;
   - por conexão TCP, que database, role e versão são os esperados e que o identificador aleatório da
     missão está gravado no próprio banco;
   - que os timeouts do ADR 0010 estão em vigor, sem opções no driver.
5. A role da aplicação é dona do database, mas não é superusuária. Os timeouts de 15 s, 5 s e 30 s são
   definidos no database, como o ADR 0010 determina.
6. Processos filhos recebem só variáveis de sistema e as do perfil. Variáveis de banco, `PG*`,
   `DOCKER_HOST` e chaves de serviços não são repassadas. O E2E também recusa `src/backend/.env`.
7. As portas saem de 200 blocos entre 21000 e 22999, abaixo das faixas dinâmicas do Windows. A escolha
   é feita sob uma trava do clone e respeita missões paradas. Uma porta já atribuída nunca é trocada
   automaticamente.
8. Não há comando que apague dados. `cleanup` só imprime os comandos, que passam pela aprovação humana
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

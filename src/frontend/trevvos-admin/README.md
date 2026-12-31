# Trevvos Admin • KM One

Aplicação interna em homologação. Consulte a decisão em [ADR do painel](../../../docs/decisions/20261231-kmone-admin.md).

## Laboratório em Git Bash

Na raiz do monorepo, com Node 24, npm e um banco descartável para DEV, rode em dois terminais. Instale as dependências e valide o módulo primeiro.

```bash
cd src/backend
npm ci
npx vitest run src/admin
npm run build
```

Configure Identity e o banco conforme o README do backend. Aplique as migrações do repositório em ordem, inclusive 20261231120000_kmone_admin.sql, pelo processo de migrações existente. Nunca execute as seções up e down juntas. Verifique banco, proprietário e papel da API antes de conceder permissões. Exemplo apenas para um papel restrito chamado kmone_dev_runtime, substituindo-o pelo papel real de DEV.

```sql
SELECT current_database(), current_user;
GRANT USAGE ON SCHEMA kmone_admin TO kmone_dev_runtime;
GRANT SELECT ON kmone_admin.support_access TO kmone_dev_runtime;
GRANT INSERT ON kmone_admin.audit TO kmone_dev_runtime;
SELECT has_table_privilege('kmone_dev_runtime','kmone_admin.audit','INSERT') AS pode_auditar,
       has_table_privilege('kmone_dev_runtime','kmone_admin.audit','DELETE') AS pode_apagar,
       has_table_privilege('kmone_dev_runtime','kmone_admin.support_access','INSERT') AS pode_aprovar;
```

Espere verdadeiro, falso e falso. Confira também a leitura dos campos usados em identity.users, identity.sessions, drivers, collective_offers, driver_record_streams e driver_records. Não use o proprietário como usuário de execução.

Configure KMONE_ADMIN_BFF_SECRET em ambos os servidores com o mesmo segredo aleatório de 32 bytes em hexadecimal minúsculo por ambiente. Gere no gerenciador de segredos. Nunca use NEXT_PUBLIC, argumentos de linha de comando, logs, repositório ou a chave JWT. Remova X-Trevvos-Admin dos logs do proxy e do APM. A rotação invalida os cookies existentes.

Na API configure KMONE_ADMIN_GOOGLE_CLIENT_ID igual a ADMIN_GOOGLE_CLIENT_ID do painel e KMONE_ADMIN_GOOGLE_EMAIL com a conta Gmail verificada. Para o primeiro acesso, deixe KMONE_ADMIN_USER_ID ausente, KMONE_ADMIN_ENABLED=false, KMONE_ADMIN_SUPPORT_ENABLED=false e KMONE_ADMIN_ENROLL=true. Entre uma vez e confirme a mensagem de identidade pendente. Confira o vínculo Google no banco de DEV. Em seguida configure KMONE_ADMIN_ENROLL=false e KMONE_ADMIN_USER_ID com o UUID de identity.users da conta do operador, KMONE_ADMIN_ENABLED=true e KMONE_ADMIN_SUPPORT_ENABLED=false. Reinicie a API de DEV. Para desligar todo o painel, desative KMONE_ADMIN_ENABLED e reinicie. O UUID do motorista é outro identificador.

No segundo terminal crie .env.local em src/frontend/trevvos-admin. Use a origem exata do navegador, a porta efetiva da API e um cliente Web exclusivo, diferente do GOOGLE_CLIENT_ID do Android. Registre a origem JavaScript do painel nesse cliente. Não use segredo OAuth no navegador.

```dotenv
ADMIN_ORIGIN=http://127.0.0.1:3001
TREVVOS_API_ORIGIN=http://127.0.0.1:3000
ADMIN_GOOGLE_CLIENT_ID=SUBSTITUIR.apps.googleusercontent.com
```

```bash
cd src/frontend/trevvos-admin
npm ci
npm run check
npm run build
npm test
npm run dev -- -p 3001
```

O teste sobe o build Next com um provedor simulado em loopback e chaves descartáveis. Para usar a API de DEV inclua também KMONE_ADMIN_BFF_SECRET no ambiente local do servidor Next e execute npm run start:dev na pasta do backend já configurado.

Abra http://127.0.0.1:3001 com o operador de teste. O servidor escuta em loopback por padrão. Para ambientes remotos, configure um host privado com proxy HTTPS, limite de corpo, proteção de rede, redirecionamentos desativados na API e limites de requisições. O login dura até 15 minutos sem renovação automática. Ao sair, a interface remove o cookie e tenta revogar a sessão. Uma falha de rede pode impedir a revogação no servidor.

## Roteiro para aprender com o painel

1. **Next.js e TypeScript.** Abra app/panel.tsx e a aba Network do navegador. Pesquise uma cidade e siga a ação drivers até app/api/admin/route.ts. Esse intermediário é um BFF, um backend específico da interface. Veja o código IBGE enviado e confira que o token da API não aparece no JSON. Não compartilhe HAR ou cookies.
2. **NestJS e autorização.** Siga o POST até AdminController e AdminService. O guard verifica quem fez a chamada. O serviço decide se essa conta pode executar a ação. Teste sem sessão (401), com outra conta (403) e com o operador (200). Revogue a sessão de teste e repita.
3. **PostgreSQL e Neon.** No banco de desenvolvimento, rode o plano abaixo. Procure o número real de linhas lidas e quantas páginas já estavam em memória. O ANALYZE executa a consulta. Evite usá-lo em escritas ou numa base real sem avaliar impacto.
4. **Vitest e revisão no GitHub.** Leia admin.service.spec.ts, altere a expectativa de um teste local e veja a falha. Restaure o teste antes de abrir o PR. Compare testes de autorização com o ensaio real de permissões no banco.
5. **Observabilidade, próxima etapa.** Medir duração p95 e erros por ação com OpenTelemetry. Visualizar no Azure Monitor/Application Insights ou Grafana. Um painel operacional responde quantos registros chegaram. Um trace explica em qual etapa houve atraso. Um log técnico pode trazer SQLSTATE 42501. Usar o ID da requisição para correlação, sem e-mail, nome, valor, ticket ou token como dimensão. Essas integrações ainda não foram instaladas.

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT platform, count(*), max(received_at)
FROM public.collective_offers
WHERE received_at >= now() - interval '7 days'
GROUP BY platform;
```

## Ensaio do suporte com contas sintéticas

Habilite KMONE_ADMIN_SUPPORT_ENABLED=true apenas no laboratório. Use uma conexão de aprovação independente do runtime. Exemplo para psql com as variáveis operator_id e driver_id definidas com UUIDs de teste. Uma concessão exige solicitação registrada fora do painel e tem limite de uma hora.

```sql
INSERT INTO kmone_admin.support_access(ticket,operator_id,driver_id,expires_at)
VALUES ('KM-101', :'operator_id', :'driver_id', now()+interval '10 minutes');
```

Confira os totais por categoria de KM-101. Troque de motorista e espere 403. Retorne à conta inicial, revogue pelo papel de aprovação e repita.

```sql
UPDATE kmone_admin.support_access SET revoked_at=clock_timestamp()
WHERE ticket='KM-101' AND revoked_at IS NULL;
SELECT logged_at,action,allowed FROM kmone_admin.audit
WHERE ticket='KM-101' ORDER BY logged_at DESC;
```

Revogação impede a próxima consulta. Valores já entregues ficam visíveis por até 60 segundos, limitados à validade informada pelo servidor, e são ocultados ao trocar de aba. A interface não impede que o operador copie o que já recebeu. Desligue o recurso após o ensaio.

## Conferência para implantação

Validar Google real, rede privada, HTTPS e cookies, papel restrito, alertas de erro, auditoria, política de retenção e regras de suporte. Testar com duas contas, sem acessar motoristas reais. Validar a aplicação completa em CI. Em caso de incidente desligar as flags, revogar acessos e preservar o histórico. O rollback da migração recusa remover tabelas não vazias.

O catálogo de municípios vem do ativo ibge-municipalities-v2026-12.tsv do KM One Android em 68c5998. Licença em app/cities-LICENSE.txt.

### Inicialização em DEV com Git Bash

Use a raiz do clone de trevvos-platform. O script scripts/kmone-admin-dev.sh é exclusivo do ambiente de desenvolvimento e do cliente Web de loopback. Ele compila em pasta temporária, guarda a credencial no Azure Container Apps e a passa ao processo Next. Use uma máquina pessoal, sem depuração de shell ou da CLI. A instalação inicial usa a CLI local para definir o segredo e pode deixar o argumento visível para ferramentas de inspeção de processos. Evite gravação de terminal ou execução em ambiente compartilhado. A credencial não deve ser copiada para o chat. A API precisa já estar publicada e a migração aplicada.

Execute git fetch origin main e fixe ADMIN_REF com o SHA revisado. Execute git show "$ADMIN_REF:scripts/kmone-admin-dev.sh" | bash -s -- enroll "$OPERATOR_EMAIL" para cadastrar. Abra o login, aguarde a confirmação de identidade pendente e encerre o servidor. Confirme pelo Neon DEV a identidade Google vinculada à conta de operação. Só depois troque enroll e o e-mail por activate e o UUID confirmado. Para os próximos acessos use start. Não use o UUID de um motorista ou outro usuário. A ativação desliga o cadastramento e deixa o suporte financeiro desligado.

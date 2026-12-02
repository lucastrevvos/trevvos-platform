# Validação da Missão 04.1

Data: 02/12/2026. Reconciliação de `chore/archive-dotnet-deca` em `afcec6c` com `main` em `daa15d8`, usando merge sem reescrever o histórico. Decisão: [ADR 0009](../decisions/0009-main-archive-reconciliation.md).

## Preservação

- Os 70 arquivos originais de `legacy/dotnet`, exceto o README documental acrescentado no arquivamento, têm blobs idênticos aos da tag histórica e da branch anterior ao merge.
- Os 136 arquivos em `src/frontend` são idênticos aos da main, incluindo Next.js, ícones oficiais, proxy e privacidade do KM One de 21/11/2026.
- Os dois workflows Azure são idênticos aos da main. A pasta ativa contém somente esses dois workflows; ambos foram lidos como YAML válido.
- O workflow .NET foi arquivado com o mesmo blob da main em `legacy/dotnet/.github/workflows/backend-dotnet10.yml`.
- `AGENTS.md` e o ADR 0008 permanecem idênticos aos da branch de arquivamento.
- A tag anotada continua em `66df9028dd508e1e5d144b24553644bd3537b99a`, apontando para o commit `327fb4bf966935d185b782caf3c24cb86011b00c`, também conferida no remoto.
- Os sete projetos da solução arquivada e suas nove referências entre projetos resolvem nos caminhos existentes.
- O diretório físico e rastreado `src/backend` contém somente `.gitkeep`. Não há solução, configuração de SDK ou Compose na raiz, nem `.env` rastreado.
- A solução duplicada da raiz foi comparada e copiada integralmente para `%TEMP%/trevvos-mission-04.1-afcec6c/Trevvos.sln`, com SHA-256 conferido antes da remoção. As diferenças são somente metadados do Visual Studio, detalhados no ADR 0009.
- Links relativos da documentação atualizada e `git diff --check` passaram. Os worktrees de main e publicação estavam limpos antes da integração.

## Comandos executados

| Diretório | Comando | Resultado |
| --- | --- | --- |
| `src/frontend/trevvos-web` | `npm ci` | Passou; zero vulnerabilidades informadas |
| `src/frontend/trevvos-web` | `npm run build` | Passou; `out/index.html` gerado |
| `src/frontend/trevvos-web` | `npm test` | 33 testes passaram em dois arquivos |
| `src/frontend/trevvos-web` | `npm run typecheck` | Passou |
| `src/frontend/kmone-landing` | `npm ci` | Passou; 26 vulnerabilidades informadas |
| `src/frontend/kmone-landing` | `npm run build` | Passou; página de privacidade incluída em `dist` |
| `src/frontend/kmone-landing` | `npm run lint` | Passou |
| `legacy/dotnet` | `dotnet build Trevvos.sln --no-restore` | Passou; zero erros e três avisos IDE0161 nas migrations existentes |
| `legacy/dotnet` | `dotnet test tests/Trevvos.UnitTests/Trevvos.UnitTests.csproj --no-build --no-restore` | 5 testes passaram |
| `legacy/dotnet` | `dotnet test tests/Trevvos.IntegrationTests/Trevvos.IntegrationTests.csproj --no-build --no-restore --filter FullyQualifiedName~FoundationConfigurationTests` | 2 testes passaram |

Ambiente de validação: Node.js `24.15.0`, npm `11.12.1` e SDK .NET `10.0.401`.

## Limites e pendências existentes

O npm informou na landing duas vulnerabilidades baixas, três moderadas, dezenove altas e duas críticas. Os manifestos e lockfiles foram preservados da main; não foi executado `npm audit fix`. A atualização de dependências requer trabalho específico posterior.

Não foram executados testes Playwright, testes dependentes de PostgreSQL, migrations, scripts históricos de recuperação ou comandos de implantação. A validação de publicação nesta missão verifica os arquivos de workflow e sua preservação; não atesta o estado dos serviços externos.

Nenhum novo backend foi inicializado. A próxima construção será realizada manualmente pelo proprietário pelo Método DECA.

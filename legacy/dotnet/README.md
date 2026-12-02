# Arquivo histórico .NET

Este diretório preserva a implementação .NET existente em 02/12/2026. Ele não é o backend ativo da próxima aplicação. A decisão está no [ADR 0008](../../docs/decisions/0008-dotnet-archive-and-deca-boundary.md).

A tag `dotnet-before-deca-2026-12-02` contém o estado anterior ao arquivamento. O código, as migrations existentes, os testes e os arquivos de suporte foram movidos sem alteração de conteúdo, mantendo os caminhos relativos.

## Conteúdo

- `Trevvos.sln`, `global.json` e `Directory.Build.props`: solução e configurações .NET.
- `src/backend`: cinco projetos, configurações, exemplo de configuração e Compose originais.
- `tests`: projetos de testes unitários e de integração originais.
- `docker-compose.yml` e `.env.example`: infraestrutura e exemplo de ambiente anteriormente na raiz.
- `scripts`: scripts históricos de restore, build, execução e testes.
- `trevvos-resume-kmone.ps1`: script histórico de recuperação; não executar como parte da preparação DECA.
- `.github/workflows/backend-dotnet10.yml`: workflow trazido pela main na reconciliação da Missão 04.1 e arquivado sem alteração. O GitHub Actions só descobre workflows na pasta `.github/workflows` da raiz; esta cópia não está ativa e mantém os caminhos históricos.

## Consulta e validação do legado

Use `legacy/dotnet` como diretório de trabalho para resolver o SDK e os caminhos da solução. A validação sem banco pode usar:

```powershell
dotnet build Trevvos.sln
dotnet test tests/Trevvos.UnitTests/Trevvos.UnitTests.csproj --no-build
dotnet test tests/Trevvos.IntegrationTests/Trevvos.IntegrationTests.csproj --no-build --filter FullyQualifiedName~FoundationConfigurationTests
```

Os testes de repositório de ofertas dependem de um PostgreSQL de testes. Eles não integram a validação desta reorganização; nenhum banco, contêiner ou migration deve ser iniciado por esses comandos de validação sem banco.

Os scripts foram preservados literalmente. `build.sh` e `restore.sh` também referenciam frontends em caminhos da estrutura antiga; não são comandos atuais do monorepositório. O script de recuperação pressupõe a antiga raiz e branch e não deve ser usado neste arquivo legado.

O `.env` local ignorado permanece na raiz original e não foi incluído no arquivo nem no Git. Os dois Compose históricos mantêm suas configurações originais; seu arquivamento não redefine volumes nem modifica serviços em execução.

## Validação desta preparação em 02/12/2026

- Os 70 arquivos arquivados têm blobs Git idênticos aos da tag histórica; 200 arquivos fora da reorganização e das atualizações documentais foram preservados.
- Os sete projetos da solução e suas nove referências entre projetos resolvem nos caminhos arquivados.
- `dotnet build Trevvos.sln` passou com zero erros e três avisos IDE0161 nas migrations existentes.
- Os cinco testes unitários e os dois testes de `FoundationConfigurationTests` passaram.
- Os testes com PostgreSQL não foram executados. Nenhuma migration ou operação de infraestrutura foi realizada.
- A conferência estrutural confirmou apenas `.gitkeep` em `src/backend`, links documentais válidos e nenhum `.env` rastreado.

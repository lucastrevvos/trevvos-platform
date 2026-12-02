# Desenvolvimento local

## Preparação DECA

`src/backend` está disponível somente com `.gitkeep`. Não há comando de inicialização do novo backend nesta missão. O proprietário realizará manualmente cada etapa, do primeiro comando à operação em produção, sob orientação do ChatGPT, utilizando o Método DECA.

## Frontends existentes

Os arquivos e configurações dos frontends foram preservados. Execute os comandos correspondentes ao `package.json` de cada aplicação em `src/frontend`. `scripts/dev-frontend.sh` permanece como atalho existente para o portal deste checkout.

## Legado .NET

A solução, os testes, os Compose, o exemplo de ambiente e os scripts históricos estão em [`legacy/dotnet`](../../legacy/dotnet/README.md). Consulte o README do arquivo para validar o legado sem banco. A raiz do monorepositório não contém mais uma solução .NET nem Compose ativo.

O `.env` local ignorado permanece na raiz e não foi publicado. Nenhum serviço, banco ou volume existente foi alterado pela reorganização. Os scripts históricos de build e restore combinavam operações de backend e frontend; não devem ser tratados como comandos atuais de preparação.

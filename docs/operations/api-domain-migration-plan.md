# Plano: `api.trevvos.com.br` na Azure (FLOW-005)

Status: **proposto, nada executado**. Alterar DNS ou Azure exige autorização explícita de Lucas.
Levantamento em 01/01/2027.

> **Atualização de 01/01/2027:** Lucas escolheu `flow.trevvos.com.br` para o Flow. Este plano deixou de
> ser necessário para o lançamento. Só interessa se `api.trevvos.com.br` for reaproveitado.

## Situação

| Item | Evidência |
| --- | --- |
| DNS | zona na Vercel (`ns1/ns2.vercel-dns.com`); `api` é A para `179.197.64.59` |
| Servidor | Caddy responde em HTTP e redireciona para HTTPS, que falha sem certificado. Nenhum cliente HTTPS funciona hoje |
| Mesmo servidor | `trevvos.com.br` (também com TLS quebrado), `vps` e `kmoneconnect` |
| Fora dele | `www` e `kmone` (Azure Static Web Apps), `admin` (Container App), e-mail (Zoho) |
| CAA | permite `digicert.com`, exigido pelo certificado gratuito da Azure |
| Curinga | nomes não cadastrados resolvem para a Vercel. Apagar o registro `api` sem criar outro manda o tráfego para lá |

## Quem depende de `api.trevvos.com.br`

| Consumidor | Depende? | Evidência |
| --- | --- | --- |
| KM One (app) | não | branch mais recente, `feat/kmone-private-records-v1`, usa o endereço padrão `*.azurecontainerapps.io` |
| Trevvos Admin | não | usa `TREVVOS_API_ORIGIN` do Container App; conferir o valor antes da mudança |
| Site Trevvos | não | só aparece em comentário de exemplo |
| `portaltrevvos` (arquivado) | sim, legado | implantava a API antiga nesse servidor |
| Flow publicado (3.0.0) | provável | variável do EAS aponta para o domínio. Já está sem acesso remoto |
| Flow 3.1.0 | sim | API, convites, privacidade e exclusão |

**Não verificável daqui:** o que roda no servidor antigo, se há banco ou dados nele, e consumidores
fora do GitHub. Mudar o DNS não apaga nada lá, mas não cancele o servidor sem essa checagem.

## Conclusão

Nenhum consumidor ativo encontrado, e o endereço já não atende HTTPS: risco baixo. O apex
`trevvos.com.br` é outro problema e fica fora deste plano.

## Execução (após autorização)

1. Lucas confirma que nada em uso depende do servidor antigo.
2. Anotar o registro atual: `api  A  179.197.64.59`.
3. Obter o código de verificação:
   `az containerapp show -g rg-trevvos-prod -n ca-trevvos-api-br-prod --query properties.customDomainVerificationId -o tsv`
4. Na Vercel, em DNS de `trevvos.com.br`, criar `TXT asuid.api` com esse código.
5. Trocar o A de `api` por `CNAME api → ca-trevvos-api-br-prod.bravesea-b2324f07.brazilsouth.azurecontainerapps.io`.
   Precisa ser direto, sem proxy.
6. Na Azure:

   ```
   az containerapp hostname add -g rg-trevvos-prod -n ca-trevvos-api-br-prod --hostname api.trevvos.com.br
   az containerapp hostname bind -g rg-trevvos-prod -n ca-trevvos-api-br-prod --hostname api.trevvos.com.br --environment <AMBIENTE> --validation-method CNAME
   ```
7. Validar `https://api.trevvos.com.br/health`, KM One pelo endereço antigo da Azure e o Admin.

O endereço `*.azurecontainerapps.io` continua funcionando; o KM One não precisa de atualização.

**Rollback:** remover o CNAME e recriar o A `179.197.64.59`. Volta ao estado atual, sem HTTPS.

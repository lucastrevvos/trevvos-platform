# Backlog de segurança — Trevvos Identity V1

## Escopo e evidência

Achados remanescentes da auditoria e controles para Azure Deployment e integração Android. Atualizado em 12/12/2026 na KM-BE-005.8.5. Não implementa funcionalidades nem autoriza deployment automático.

Nesta missão passaram build, typecheck, lint, 86 unitários, 50 E2E e auditoria de produção. Os três timeouts foram confirmados no database de testes, não no banco da aplicação.

P1 bloqueia homologação/deployment quando aplicável; P2 deve ser encerrado antes de produção pública ou da habilitação do fluxo afetado com dados reais; P3 é melhoria futura. Ausência comprovada no código não comprova, sozinha, falha no ambiente remoto.

## Bloqueadores do deployment Azure

| ID / prioridade | Evidência e risco | Critério para encerrar |
| --- | --- | --- |
| AZ-01 / P1 | Há arquivos modificados, não rastreados e staged. HEAD não representa toda a implementação auditada. | Consolidar/revisar commit do candidato e executar gates sobre o artefato desse commit, preservando trabalho local. Nenhum commit nesta missão. |
| AZ-02 / P1 | `src/backend/src/main.ts` não configura confiança no proxy; throttler usa `req.ip`. Efeito remoto depende da topologia. | Configurar proxies reais com confiança restrita. Testar dois clientes, headers `X-Forwarded-*` adulterados e impedir acesso que contorne a borda confiável. |
| AZ-03 / P1 | Timeouts do driver não bastaram no Neon testado. Defaults ajustados em `kmone_test`; falta evidência da aplicação. | Aplicar 15s/5s/30s ao database correto, renovar conexões e validar `current_setting()` com role/caminho da aplicação. Seguir ADR 0010. |
| AZ-04 / P1 | `package.json` tem `start` dependente de Nest CLI em devDependencies. Runtime/startup Azure não demonstrados. | Node.js 24, diretório `src/backend`, build e startup de `dist/main.js`, respeitando `PORT`; validar pacote com dependências de produção. |
| AZ-05 / P1 | HTTPS, segredos, TLS PostgreSQL, privilégios e egress são controles operacionais não inspecionados na Azure. | Confirmar HTTPS, certificado do banco, credenciais separadas, menor privilégio, segredo JWT estável e egress para Neon/certificados Google. Validar logs sem tokens, corpos sensíveis ou URLs autenticadas. |
| AZ-06 / P1 | Throttler local perde contadores em reinícios e não coordena réplicas. Limitação deliberada. | Homologar com um processo/instância ou proteção equivalente na borda. Registrar capacidade/limites; não exigir Redis para encerrar. |
| AZ-07 / P1 condicional | `20261211174056_link_drivers_to_identity.sql` adiciona NOT NULL sem backfill. Dados da aplicação não inspecionados. | Conferir tabela vazia ou planejar vínculo prévio; conferir seis migrations e recuperação no destino. Não reescrever migrations aplicadas nem descartar dados. |
| AZ-08 / P1 operacional | `/health` não consulta banco/schema: comprova liveness, não prontidão. | Definir monitoramento e smoke test de banco/schema, reinícios/erros; documentar backup/recuperação. Controle externo pode atender sem novo endpoint nesta missão. |

## Requisitos da integração Android

| ID / prioridade | Evidência e risco | Critério para encerrar |
| --- | --- | --- |
| AND-01 / P1 da integração | `test/google-login.e2e-spec.ts` usa mock. Audience, Android e nonce real não validados juntos. | Executar challenge → ID token Google com nonce → login → `/identity/me` em APK real. Conferir client ID de servidor/web, assinaturas Android e rejeição de outro cliente/replay. Não registrar tokens. |
| AND-02 / P1 da integração | Refresh rotativo; concorrência com token repetido comprova revogação. Armazenamento/concorrência Android não revisados. | Proteger tokens no dispositivo, serializar refresh, substituir após sucesso e tratar resposta perdida/401 sem reenvio cíclico do token antigo. Validar logout, reinício/expiração. |
| AND-03 / P2 antes de dados reais | `DriversService.authorizeDataSharing` limpa revogação com nova autorização na versão atual. Comprovado; reativação involuntária pelo Android é hipótese. | Exigir ação explícita no disclosure/acessibilidade e descartar comandos antigos. Testar ordem invertida, atraso, repetição e mudança de versão. Se cliente não garantir ordem, planejar atualização condicional por revisão no servidor antes de habilitar o fluxo. |
| AND-04 / P2 antes de dados reais | `canShareData` existe, mas não há ingestão de ofertas neste release. Não afirmar proteção de fluxo futuro. | Quando implementar ofertas, verificar autorização no servidor, negar por padrão e distinguir permissão do sistema de autorização de compartilhamento. Não antecipar funcionalidade em Identity. |
| AND-05 / P2 | Comportamento real com 400/401/404/429 e validade independente do JWT não validado. | Validar erros, backoff e novo login sem presumir revogação imediata do JWT ou cadastro automático de motorista. |

## Bloqueadores da produção pública

| ID / prioridade | Evidência e risco | Critério para encerrar |
| --- | --- | --- |
| PUB-01 / P2 | Sem limpeza de challenges, sessões/histórico de refresh; crescimento sem retenção. | Definir retenção, manutenção em lotes e monitoramento. Preservar hashes consumidos necessários à detecção de reutilização, respeitar FKs e avaliar índice por expiração. |
| PUB-02 / P2 | `IdentityService.loginWithGoogle` converte qualquer falha de verificação em 401; indisponibilidade pode parecer token inválido. | Separar erro temporário externo de token inválido, manter rejeição segura, limitar duração e registrar categoria sanitizada. Testar indisponibilidade sem token/erro bruto. |
| PUB-03 / P2 | Faltam cenários direcionados de logout × refresh, falha durante rotação, resposta perdida e recuperação de conexão. | Testar estado final, rollback integral e recuperação, inclusive pela infraestrutura implantada; sem retries automáticos de escrita incerta. |
| PUB-04 / P2 | Rate limiting atual cobre autenticação; rotas autenticadas também consomem banco. Capacidade/proteção pública não demonstrada. | Medir capacidade, definir limites por rota/usuário/borda, timeouts/alertas; considerar NAT e réplicas sem presumir limite global. |
| PUB-05 / P2 | Logs, retenção, restauração e privacidade do ambiente público não exercitados. | Validar sanitização, acesso aos logs, retenção, backup/restore e resposta a incidente com dados coletados. Fechar itens Azure/Android aplicáveis. |

Se homologação usar dados reais no fluxo afetado, encerrar os itens correspondentes antes de habilitá-lo. P2 não autoriza coleta sem esses controles.

## Riscos temporariamente aceitos

- **DEV-01 / P3 — aceitação temporária:** a auditoria da KM-BE-005.8.4 reportou dois advisories baixos envolvendo `minimatch` transitivo e `@nestjs/cli` nas dependências de desenvolvimento: [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w). Não houve atualização automática. Aceitos para concluir o módulo 05; o responsável técnico deve reavaliar no módulo Azure Deployment, antes de consolidar imagem/pipeline de build, e antes de produção pública. Usar build confiável e limitar dependências de runtime. A auditoria de produção da KM-BE-005.8.5 retornou zero ocorrências, sem garantir ausência absoluta de vulnerabilidades, inclusive no build.
- **Sessão stateless:** access tokens emitidos conservam validade própria, inclusive após fim da renovação, conforme ADR 0011. A ambiguidade dos 30 dias está resolvida: limita renovação, sem alterar `exp` do JWT. Não há correção pendente para invalidá-lo imediatamente.
- **Memória local:** perda de contadores em reinícios aceita na homologação sob AZ-06; escala sem controle equivalente exige reavaliação.

## Melhorias futuras

| ID / prioridade | Trabalho futuro | Condição |
| --- | --- | --- |
| FUT-01 / P3 | Avaliar duração máxima defensiva do JWT e rotação de chave. Emissor já usa 900s; token mais longo exigiria assinatura confiável. | Necessidade operacional/mudança de política; novo ADR antes de mudar regras. Não é bypass de assinatura comprovado. |
| FUT-02 / P3 | Avaliar métricas e prontidão dedicada. | Quando controles externos não atenderem; distinguir de liveness. |
| FUT-03 / P3 | Reavaliar coordenação do rate limiting/instrumentação. | Escala/carga comprovada, preservando monólito e evitando infraestrutura antecipada. |

## Itens encerrados ou documentados neste candidato

- Guard/testes fictícios implementados na KM-BE-005.8.4; projeto/isolamento confirmados pelo desenvolvedor e E2E aprovados nesta missão.
- Listener sanitizado/timeouts declarados implementados. Defaults efetivos confirmados em testes; aplicação permanece AZ-03.
- TS2307 de `supertest/types` corrigido; typecheck com testes aprovado.
- Cache `*.tsbuildinfo` ignorado/retirado do índice, preservado localmente.
- README/decisões Identity V1 atualizados; consolidação Git permanece AZ-01.

Esses encerramentos não fecham automaticamente os demais achados. Nenhum commit, push, merge, instalação de dependência, migration ou deployment foi executado nesta missão. E2E autorizados gravaram/limparam fixtures no banco isolado.

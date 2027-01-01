# Exclusão completa da conta Trevvos

Status: **aprovado por Lucas em 01/01/2027 e implementado na FLOW-006**; não publicado em nenhum
ambiente. Complementa `20270101-flow-account-deletion.md`.

## Problema

A conta criada no Flow é a identidade central Trevvos. Excluir o Flow apaga as listas, mas mantém
nome, e-mail e identificador Google em `identity`. O usuário não tem como apagar esses dados
sozinho. A Google Play exige exclusão da conta criada no app e dos dados associados.

## Decisão

Duas opções separadas, no app e na página web:

| Opção | Efeito |
| --- | --- |
| Excluir dados do Flow (já existe) | apaga o Flow; mantém a conta e os outros produtos |
| Excluir conta Trevvos | apaga os dados de todos os produtos e a identidade |

### Fluxo autenticado

1. `GET /identity/account/deletion-preview`: produtos com dados e impedimentos.
2. Nova autenticação Google com nonce. Sessão aberta não basta para uma ação irreversível.
3. `POST /identity/account/delete` com bearer, `idToken` recente e confirmação
   `DELETE_TREVVOS_ACCOUNT`. O servidor exige que o Google e a sessão sejam da mesma identidade
   e nunca aceita um `userId` enviado pelo cliente.
4. Transação única: bloqueia a identidade, chama cada módulo, encerra sessões, apaga a identidade.
   Qualquer falha desfaz tudo.

Cada módulo implementa um contrato pequeno (`preview` e `erase(tx, userId)`) e apaga só as próprias
tabelas. Identity coordena, sem ler tabelas alheias.

### Efeito por módulo

| Módulo | Tratamento |
| --- | --- |
| Flow | mesma lógica atual, dentro da transação |
| KM One | apagar `collective_offers` (sem cascata) e `drivers`; registros e acessos de suporte saem em cascata |
| Auditoria do Admin | guarda só UUIDs; manter com prazo definido |
| Commerce | bloquear (409) o único dono de organização até transferir ou encerrar; senão remover a participação |
| Estoque do Commerce | `inventory_movements.actor_user_id` é obrigatório e o histórico deve ser preservado |
| Operador do Admin | impedir; exige troca prévia do operador |

### Identidade: anonimizar a linha

Apagar `external_identities`, `refresh_tokens` e `sessions`; em `users`, anular `email` e
`display_name` e gravar `deleted_at`. O UUID fica sem ligação com a pessoa, o que preserva o
histórico de estoque e impede recriar dados. Novo login com o mesmo Google cria outra conta.

### Tokens ainda válidos e concorrência

KM One e Commerce aceitam o token de acesso por até 15 minutos sem consultar a sessão. Um gatilho no
banco (`identity.reject_deleted_user`, SQLSTATE `TV410`, resposta 401) impede criar sessão, vínculo
Google, motorista ou participação para conta excluída. O bloqueio da linha em `identity.users` fecha
também a corrida com requisições em andamento. Ordem dos locks: participações, usuário, sessões, dados.

## Implementação

- Backend: `src/account-deletion`, um arquivo `*-account-data.ts` por módulo e a migration
  `20270101190000_identity_account_deletion.sql`, que **deve rodar antes da imagem**. A imagem
  anterior funciona com o schema novo.
- Novo `POST /commerce/organizations/:id/ownership`: o Commerce não tinha como transferir a
  propriedade. O dono anterior vira administrador.
- Página web e Perfil do app com as duas opções.

## Limites

- **Encerrar organização ainda não existe.** Um dono sem outro membro fica bloqueado. Requer decidir
  o destino do catálogo e do histórico de estoque. Até lá, atendimento por e-mail.
- Outros aparelhos do titular perdem o acesso, mas as listas locais ficam neles até limpar os dados.
- O KM One ainda oferece exclusão por e-mail; usar o novo fluxo no app dele é outra entrega.
- A exclusão não alcança cópias de segurança.

## Retenção: proposta para decisão de Lucas

Hoje só o uso da IA tem limpeza automática. Os demais prazos dependem de decisão e, depois, de rotina.

| Dado | Hoje | Proposta |
| --- | --- | --- |
| Uso da IA | 90 dias, apagado no uso seguinte | manter |
| Sessões e tokens expirados, desafios de login | sem limpeza | 30 dias após expirar |
| Auditoria do Admin (UUID, sem nome) | sem limpeza | 12 meses |
| Backups manuais na máquina de Lucas | sem prazo | 30 dias |
| Histórico do Neon | conforme o plano contratado; não verificado | confirmar no painel |
| Identificador de conta excluída | permanente, sem dados pessoais | manter |

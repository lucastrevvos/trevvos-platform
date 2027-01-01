# Exclusão completa da conta Trevvos

Status: **proposto, não implementado**. Altera autenticação e dados de outros módulos: requer
aprovação de Lucas e missão própria. Complementa `20270101-flow-account-deletion.md`.

## Problema

A conta criada no Flow é a identidade central Trevvos. Excluir o Flow apaga as listas, mas mantém
nome, e-mail e identificador Google em `identity`. O usuário não tem como apagar esses dados
sozinho. A Google Play exige exclusão da conta criada no app e dos dados associados.

## Decisão proposta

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
| Commerce | impedir (409) se for dono único de organização; senão remover a participação |
| Estoque do Commerce | `inventory_movements.actor_user_id` é obrigatório e o histórico deve ser preservado |
| Operador do Admin | impedir; exige troca prévia do operador |

### Identidade: anonimizar a linha

Apagar `external_identities`, `refresh_tokens` e `sessions`; em `users`, anular `email` e
`display_name` e gravar `deleted_at`. O UUID fica sem ligação com a pessoa, o que preserva o
histórico de estoque e impede recriar dados. Novo login com o mesmo Google cria outra conta.

### Ponto crítico: tokens ainda válidos

KM One e Commerce aceitam o token de acesso por até 15 minutos sem consultar a sessão. Após a
exclusão, um token antigo poderia recriar um motorista. A implementação precisa rejeitar contas com
`deleted_at` nesses módulos, com teste de regressão do KM One.

## Entrega

1. Migration `identity.users.deleted_at`, rejeição de contas excluídas e testes dos módulos atuais.
2. Contratos de exclusão por módulo e endpoints.
3. Flow: duas opções no Perfil e na página web. Atualizar a política de privacidade.
4. KM One: trocar a solicitação por e-mail pelo mesmo fluxo, em versão própria.

Testes: só Flow; Flow e KM One; dono de organização; operador; falha no meio desfaz tudo; token
antigo rejeitado; outra conta intacta; duas solicitações simultâneas; novo login começa vazio.

## Decisões pendentes

1. Dono único de organização: impedir (recomendado) ou apagar a organização?
2. Prazo da auditoria do Admin e dos backups.
3. Momento: recomendado concluir as etapas 1 a 3 **antes do lançamento público**. Até lá, teste
   interno com exclusão por e-mail.

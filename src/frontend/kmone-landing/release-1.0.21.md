# KM One 1.0.21 · Segurança dos dados e lançamento

## Evidência de teste interno

A versão 21 instalada pela faixa interna preservou o histórico local. Após a correção das permissões da API, a sincronização trouxe os sete registros anteriores da conta de teste. Nenhum ficou elegível para estatísticas. Uma nova corrida elevou a contagem para oito, com uma elegível. Esse teste confirma uma sessão autenticada, sem demonstrar novo login após logout. Não há restauração entre aparelhos.

## Revisão da declaração no Play Console

As respostas abaixo descrevem os fluxos da versão 21. Compare a declaração atual com todas as versões distribuídas e SDKs antes de enviar o formulário.

| Tipo a revisar | Motivo | Tratamento proposto |
| --- | --- | --- |
| Outras informações financeiras | Valores recebidos em corridas e movimentações financeiras | Coletados, opcionais, armazenados. Funcionalidade do app para sincronização. Conferir também a finalidade das comparações de valores autorizadas separadamente. |
| Histórico de compras | Abastecimentos e despesas que representam compras ou transações realizadas pelo usuário | Coletado, opcional, armazenado. Funcionalidade do app. Esses registros não entram na comparação de corridas. |
| Outros conteúdos gerados pelo usuário | Lançamentos manuais, categorias e métricas de deslocamentos | Revisar a cobertura dos campos estruturados que não caibam nos tipos mais específicos. Não são enviados texto livre ou notas nesse fluxo. |
| Nome, e-mail e IDs de usuário | Identidade Google e conta Trevvos | Manter cobertura de autenticação e gerenciamento da conta. A opção de sincronização não torna o login opcional. |
| Município e localização aproximada | Município de trabalho obrigatório no perfil e município da oferta quando identificado | Distinguir área de trabalho declarada de localização física. Conferir também dados derivados de IP pelos SDKs. Não há GPS no lote de registros. |
| Interações no app e identificadores do dispositivo ou outros IDs | Firebase Analytics, controles por instalação e eventos de uso | Revisar os dados efetivamente tratados pelos SDKs, inclusive com Analytics desativado. O uso analítico do aplicativo tem controle separado. |

O lote de registros é vinculado à conta, persiste e não contém cartão, senha bancária ou conta bancária. A transmissão à própria Trevvos é coleta. Verificar separadamente se ocorre compartilhamento com terceiros, considerando contratos, finalidade dos provedores e configurações do Firebase. Confirmar criptografia em trânsito em todos os fluxos. A categoria Análise na Play trata de uso e desempenho do app. Não enquadrar automaticamente pesquisa de preços de mercado nessa categoria.

## Antes da liberação pública

1. Conferir a política publicada em https://kmone.trevvos.com.br/privacidade/ e o pedido externo em https://kmone.trevvos.com.br/privacidade/#excluir-conta em navegador sem sessão. Validar o endereço de contato e o procedimento de exclusão, inclusive cópias de segurança e retenção.
2. Conferir no app o caminho Configurações → Minha conta. Revisar consentimento, política, exclusão e a declaração do Play Console antes da distribuição. Evitar revogar ou apagar cópias de usuários reais para testes.
3. Validar um login novo em conta de teste e a continuidade do fluxo de ofertas. Verificar em DEV com contas descartáveis a exclusão com duas instalações, o isolamento entre contas e a revogação pendente sem rede.
4. Em futuras migrações, testar com o papel de execução da API. Ele precisa consultar, inserir e atualizar ativações, além de consultar, inserir, atualizar e excluir registros. Manter os fechamentos mensais separados. Não executar o fechamento até a revisão de retenção e risco de identificação.

## Referências

- [Segurança dos dados](https://support.google.com/googleplay/android-developer/answer/10787469?hl=pt-BR)
- [Exclusão de contas](https://support.google.com/googleplay/android-developer/answer/13327111?hl=pt-BR)
- [Divulgação dos SDKs Firebase](https://firebase.google.com/docs/android/play-data-disclosure?hl=pt-br)

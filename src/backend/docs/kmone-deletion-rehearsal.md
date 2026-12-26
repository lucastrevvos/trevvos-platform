# KM One — atendimento de pedidos de exclusão

O botão da 1.0.20 abre instruções. A solicitação começa quando o motorista envia a mensagem. O link público é https://kmone.trevvos.com.br/privacidade/#excluir-conta. Não há exclusão automática pelo aplicativo.

## Atendimento

1. Confirmar que a caixa contato@trevvos.com.br recebe mensagens. Registrar o pedido com protocolo restrito, data, escopo e responsável. Nunca pedir senha, código, token ou informações sobre passageiros.
2. Verificar a titularidade por canal confiável associado à conta. Conferir o vínculo do provedor com a identidade e o motorista. Um remetente ou um endereço de e-mail isolado é insuficiente. Encaminhar casos de perda de acesso ou identidade ambígua para verificação assistida.
3. Distinguir exclusão de conta, retirada da autorização coletiva e limpeza de arquivos locais. Explicar que excluir a conta encerra o acesso e que o histórico no aparelho pode continuar armazenado. O identificador local deriva do provedor e do identificador Google. Uma nova entrada com a mesma identidade pode voltar a expor o histórico que permaneceu no aparelho.
4. Verificar dependências atuais, outras aplicações, sessões e registros obrigatórios antes de executar. Se houver identidade compartilhada, associação a uma organização, histórico no Commerce ou dúvida sobre o escopo, interromper a remoção global e encaminhar para análise. As sessões atuais não identificam o produto. A ausência de uma chave estrangeira não prova uso exclusivo.
5. Para uma conta exclusiva e verificada, usar atendimento técnico autorizado. Em transação, bloquear a identidade e o motorista, conferir novamente o escopo, impedir novos envios, revogar sessões, remover tokens, sessões, ofertas vinculadas, motorista, vínculos externos e identidade exclusiva. Reverter em caso de divergência ou concorrência. A visão collective_market_daily deriva das ofertas. Não excluir dados de outros motoristas.
6. Conferir a inexistência de vínculos residuais, rejeição do acesso anterior e de novos envios com as credenciais antigas. Conferir filas, logs, backups, Analytics e fornecedores separadamente. Documentar o motivo e o prazo real de eventual retenção. Não prometer apagamento de arquivos locais nem da conta Google.
7. Responder ao titular pelo canal validado com o protocolo, escopo concluído, exceções e prazos. Registrar somente a evidência mínima necessária.

## Ensaio de integridade

Executar o bloco completo de [teste com identidades sintéticas](./kmone-deletion-rehearsal.sql) exclusivamente em kmone_test, em ambiente de teste isolado. O bloco não recebe IDs de usuários existentes. Cria duas contas, remove a primeira, verifica os vínculos da segunda e reverte o ensaio por subtransação. Qualquer falha interrompe o bloco. Não adaptar esse arquivo para apagar uma conta real.

Em 26/12/2026 o bloco passou em trevvos-platform-testing, kmone_test. O ensaio valida as relações no PostgreSQL. Permanecem fora do ensaio o recebimento do e-mail, a comprovação de titularidade, as requisições HTTP com tokens revogados, a concorrência, o cenário multiproduto e os prazos de retenção. Validar essas etapas antes de atestar o fluxo completo.

# KM One 1.0.21 · Revisão para teste interno

## Evidências e limites

O teste em DEV terminou com 8 registros somando R$ 310,00 em movimentações, revisão 4, pausa desligada e nenhuma corrida elegível após revogar estatísticas. Essa soma inclui despesas. O resultado não demonstra lucro, restauração em outro aparelho ou aprovação de produção.

## Conferência da Play Console

Revisar o formulário em conjunto com todas as versões distribuídas, dados de autenticação, ofertas, permissões e SDKs. Este roteiro cobre a mudança do fluxo de registros. As classificações abaixo são propostas para conferência com o formulário vigente.

- Verificar Outras informações financeiras para valores de corridas, receitas e despesas e Histórico de compras para pagamentos de abastecimentos e outras compras registradas. Não há cartão ou dados bancários no lote de registros.
- Conferir atividade no app e outros conteúdos gerados pelo usuário, identificadores, vínculo à conta e município declarado. A sincronização de registros não envia coordenadas, endereços, notas, descrições ou imagens.
- A cópia sai do aparelho e persiste no servidor. É opcional e atende à funcionalidade do app. A participação em estatísticas é opcional e tem finalidade analítica separada. O login e o município de trabalho seguem obrigatórios. Avaliar compartilhamento e fornecedores separadamente.
- Verificar divulgação antes da autorização, envio em segundo plano, criptografia em trânsito, procedimentos de retenção e exclusão na conta e fora do app. Não prometer restauração ou anonimização garantida.
- Referências oficiais em https://support.google.com/googleplay/android-developer/answer/10787469?hl=pt-BR e https://support.google.com/googleplay/android-developer/answer/13327111?hl=pt-BR

## Ordem de implantação proposta

1. Em DEV, confirmar exclusão entre duas instalações com conta descartável e preservação de outra conta. Verificar revogação pendente sem rede. Revisar retenção, tratamento de cópias de segurança e risco de identificação antes do primeiro fechamento mensal. Manter a função de fechamento sem execução.
2. Conferir a política e as perguntas frequentes com o aplicativo. Atualizar a data de publicação e conferir os atalhos de exclusão. Publicar apenas após aprovação. Revisar o formulário da Play antes de distribuir o pacote.
3. Com autorização para PROD, registrar a imagem atual, o estado do banco, a capacidade de recuperação e as dependências da API completa, incluindo Commerce. Conferir migrations pendentes no destino. Para registros, respeitar a ordem 20261230150000 e 20261230183000. Verificar privilégios da role usada pela API. Não executar migrations alheias automaticamente.
4. Validar a imagem aprovada, a rota de saúde, o retorno 401 sem sessão e o fluxo autenticado com conta de teste. Em caso de falha, suspender a distribuição e preservar os dados e as decisões de pausa e revogação. Não desfazer o esquema com dados ativos.
5. Conferir disponibilidade do código 21 na Play, OAuth de produção e certificado de assinatura da Play. Gerar AAB de release assinado. Usar a faixa interna para testar atualização da versão 20 sem desinstalar, login Google, manutenção do histórico, ausência de consentimentos automáticos e sincronização autenticada. Só então decidir a liberação pública.

## Sugestão de notas da versão

Agora você pode sincronizar os registros na sua conta e pausar os envios sem apagar a cópia. Em Sincronização e privacidade, escolha separadamente se deseja contribuir com estatísticas de corridas salvas.

import { Controller, Get, Res } from "@nestjs/common";
import type { Response } from "express";
import { randomBytes } from "node:crypto";

// Keep in sync with privacy-policy.md in the mobile repository.
@Controller("flow")
export class FlowPrivacyPageController {
  @Get("privacy")
  page(@Res() res: Response) {
    const nonce = randomBytes(18).toString("base64");
    res.set({
      "Cache-Control": "public, max-age=300",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    res.status(200).type("html")
      .send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Política de Privacidade | Trevvos Flow</title>
<style nonce="${nonce}">body{font:16px/1.6 system-ui,sans-serif;background:#071421;color:#f2f5f8;margin:0;padding:24px}main{max-width:720px;margin:24px auto}h1,h2{line-height:1.25}a{color:#76e9ca}</style></head>
<body><main><h1>Política de Privacidade do Trevvos Flow</h1>
<p>Última atualização: 1º de janeiro de 2027. O Trevvos Flow é um aplicativo de listas da Trevvos.</p>
<h2>Dados que tratamos</h2><ul>
<li><strong>Conta:</strong> nome, e-mail e identificador da sua conta Google, recebidos no login, e registros de sessão.</li>
<li><strong>Listas compartilhadas:</strong> títulos, itens, participantes, permissões e convites, armazenados em nossos servidores.</li>
<li><strong>Listas locais:</strong> ficam no aparelho e não são sincronizadas com nossos servidores. O backup do Android pode copiá-las para a sua conta Google, conforme as configurações do aparelho.</li>
<li><strong>Sugestões por IA:</strong> somente quando você toca em Sugerir itens, enviamos o título, o tipo e até 50 itens da lista à OpenAI para gerar sugestões. Isso vale também para listas locais. Não enviamos seu nome nem seu e-mail. Segundo a OpenAI, dados da API não são usados para treinar modelos por padrão e podem ficar em registros de segurança por até 30 dias. Evite incluir dados sensíveis nessas listas.</li>
<li><strong>Uso da IA:</strong> registramos conta, data, modelo, resultado e quantidade de processamento para controlar limites. Não guardamos nesse registro o conteúdo da lista nem as sugestões.</li>
</ul>
<h2>Para que usamos</h2><p>Para autenticar você, manter e compartilhar suas listas, gerar sugestões a seu pedido, proteger o serviço e controlar custos. Não vendemos seus dados nem os usamos para publicidade.</p>
<h2>Com quem compartilhamos</h2><p>Participantes de uma lista compartilhada veem o conteúdo dela. Quem recebe um convite pode entrar na lista enquanto ele for válido. Usamos Google (login), Microsoft Azure (hospedagem), Neon (banco de dados) e OpenAI (sugestões), que podem tratar dados fora do Brasil.</p>
<h2>Segurança</h2><p>Os dados trafegam com criptografia (HTTPS). A credencial de sessão fica no armazenamento seguro do aparelho.</p>
<h2>Exclusão</h2><p>No app, em Perfil, ou pela <a href="/flow/account-deletion">página de exclusão</a>, você escolhe:</p><ul>
<li><strong>Somente os dados do Flow:</strong> apaga as listas que você possui, para todos os participantes, e remove você das listas de outras pessoas. Sua conta Trevvos continua.</li>
<li><strong>Conta Trevvos completa:</strong> apaga também nome, e-mail, vínculo com o Google, sessões e os dados do KM One e do Commerce ligados a você. Pede uma nova confirmação com o Google.</li>
<li>Se você for o único proprietário de uma organização no Commerce, é preciso transferir a propriedade ou encerrar a organização antes de excluir a conta completa.</li>
<li>Itens que você adicionou a listas de outras pessoas e o histórico de estoque de organizações permanecem, sem seu nome ou e-mail.</li>
<li>Listas locais são apagadas no aparelho em que você faz a exclusão pelo app. Em outros aparelhos, limpe os dados do app.</li>
</ul>
<h2>Por quanto tempo guardamos</h2><ul>
<li>Conta e listas compartilhadas: enquanto a conta existir.</li>
<li>Registros de uso da IA: 90 dias, apagados no uso seguinte da função. Na exclusão, são desvinculados de você.</li>
<li>Após excluir somente o Flow: um identificador interno e a data, enquanto a conta Trevvos existir, para impedir que sessões antigas recriem dados.</li>
<li>Após excluir a conta completa: um identificador interno sem dados pessoais e as datas de criação e exclusão, para preservar registros de terceiros.</li>
<li>Cópias de segurança: por período limitado.</li>
</ul>
<h2>Seus direitos e contato</h2><p>Para acessar, corrigir ou excluir seus dados, ou tirar dúvidas, escreva para <a href="mailto:contato@trevvos.com.br">contato@trevvos.com.br</a>.</p>
</main></body></html>`);
  }
}

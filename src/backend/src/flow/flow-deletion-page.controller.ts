import { Controller, Get, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Response } from "express";
import { randomBytes } from "node:crypto";

@Controller("flow")
export class FlowDeletionPageController {
  constructor(private readonly config: ConfigService) {}
  @Get("account-deletion")
  page(@Res() res: Response) {
    const clientId = this.config.get<string>("GOOGLE_CLIENT_ID") ?? "";
    const valid = /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(
      clientId,
    );
    const nonce = randomBytes(18).toString("base64");
    res.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}' https://accounts.google.com/gsi/client; style-src 'nonce-${nonce}' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; img-src data:; connect-src 'self' https://accounts.google.com/gsi/; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    res.status(valid ? 200 : 503).type("html")
      .send(`<!doctype html><html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Excluir conta | Trevvos Flow</title>
<style nonce="${nonce}">body{font:16px/1.6 system-ui,sans-serif;background:#071421;color:#f2f5f8;margin:0;padding:24px}main{max-width:600px;margin:48px auto;padding:28px;border:1px solid #32485c;border-radius:14px;background:#122333}h1{line-height:1.2}button{font:inherit;padding:12px 18px;background:#a82f45;color:white;border:0;border-radius:8px;cursor:pointer}button:disabled{opacity:.5;cursor:default}label{display:block;margin:16px 0}#status{min-height:24px}small{color:#bbcbd9}</style></head>
<body><main><h1>Excluir conta do Trevvos Flow</h1><p>Entre com a mesma conta Google usada no Flow para excluir sua conta deste produto.</p>
<ul><li>Suas listas compartilhadas de propriedade própria serão apagadas para todos os participantes, incluindo itens e convites.</li><li>Sua participação, convites criados e identificação de edição em listas de outras pessoas serão removidos. As listas e o conteúdo colaborativo dessas pessoas permanecem.</li><li>As sessões antigas deixam de acessar o Flow. Listas locais são removidas em dispositivos que receberem a exclusão; dispositivos offline ou desinstalados precisam ser atualizados ou ter seus dados apagados nas configurações Android.</li><li>O login central Trevvos e os dados de outros produtos não serão excluídos. Um marcador técnico de exclusão é mantido para impedir a recuperação de dados antigos.</li></ul>
<div id="google"></div><div id="confirm" hidden><p id="account"></p><label><input type="checkbox" id="agree"> Entendo que a exclusão é irreversível e afeta minhas listas compartilhadas.</label><button id="delete" disabled>Excluir conta do Flow</button></div>
<p id="status" role="status" aria-live="polite">${valid ? "Carregando login Google…" : "Login temporariamente indisponível. Tente novamente mais tarde."}</p></main>
${
  valid
    ? `<script nonce="${nonce}" src="https://accounts.google.com/gsi/client" async></script><script nonce="${nonce}">
window.addEventListener("load", async () => {
 const status=document.getElementById("status"), confirm=document.getElementById("confirm"), button=document.getElementById("delete"), agree=document.getElementById("agree"), account=document.getElementById("account");
 let token=null;
 const request=async (path,method="GET",body,auth=null)=>{
  const response=await fetch(path,{method,headers:{...(body?{"Content-Type":"application/json"}:{}),...(auth?{"Authorization":"Bearer "+auth}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:"omit",cache:"no-store",redirect:"error"});
  if(!response.ok) throw new Error("request failed"); return response.status===204?null:response.json();
 };
 try {
  const challenge=await request("/identity/auth/challenge","POST",{});
  google.accounts.id.initialize({client_id:${JSON.stringify(clientId)},nonce:challenge.nonce,auto_select:false,callback:async (result)=>{
   if(token) return;
   try{status.textContent="Validando conta…";const signed=await request("/identity/auth/google","POST",{idToken:result.credential});const user=await request("/identity/me","GET",undefined,signed.accessToken);token=signed.accessToken;account.textContent="Conta: "+(user.email||user.displayName||"Google");document.getElementById("google").hidden=true;confirm.hidden=false;status.textContent="Revise a confirmação antes de excluir.";}
   catch{status.textContent="Não foi possível autenticar. Recarregue a página e tente novamente.";}
  }});
  google.accounts.id.renderButton(document.getElementById("google"),{theme:"outline",size:"large",text:"signin_with",locale:"pt-BR"});
  status.textContent="Entre com o Google para continuar.";
 } catch {status.textContent="Login indisponível. Recarregue e tente novamente.";}
 agree.addEventListener("change",()=>{button.disabled=!agree.checked||!token;});
 button.addEventListener("click",async()=>{
  if(!token||!agree.checked||button.disabled)return;
  button.disabled=true;agree.disabled=true;status.textContent="Excluindo conta…";
  try{await request("/v1/todo/account/delete","POST",{confirmation:"DELETE_FLOW_ACCOUNT"},token);status.textContent="Conta Flow excluída. Você pode fechar esta página.";confirm.hidden=true;await request("/identity/auth/logout","POST",{},token).catch(()=>{});token=null;}
  catch{status.textContent="Não foi possível confirmar a exclusão. Recarregue a página para tentar novamente.";token=null;confirm.hidden=true;}
 });
});</script>`
    : ""
}
</body></html>`);
  }
}

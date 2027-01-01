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
<style nonce="${nonce}">body{font:16px/1.6 system-ui,sans-serif;background:#071421;color:#f2f5f8;margin:0;padding:24px}main{max-width:600px;margin:48px auto;padding:28px;border:1px solid #32485c;border-radius:14px;background:#122333}h1{line-height:1.2}button{font:inherit;padding:12px 18px;background:#a82f45;color:white;border:0;border-radius:8px;cursor:pointer}button:disabled{opacity:.5;cursor:default}label{display:block;margin:16px 0}#status{min-height:24px}small{color:#bbcbd9}a{color:#76e9ca}</style></head>
<body><main><h1>Excluir conta do Trevvos Flow</h1><p>Entre com a mesma conta Google usada no Flow. Depois, escolha o que excluir:</p>
<ul><li><strong>Somente os dados do Flow:</strong> apaga suas listas compartilhadas para todos os participantes e remove você das listas de outras pessoas. Sua conta Trevvos e os outros produtos continuam.</li><li><strong>Conta Trevvos completa:</strong> apaga também seu nome, e-mail, vínculo com o Google e os dados do KM One e do Commerce.</li></ul>
<p><small>Itens que você escreveu em listas de outras pessoas permanecem, sem ligação com você. Listas locais são apagadas no aparelho em que você fizer a exclusão pelo app; nos demais, limpe os dados do app nas configurações do Android. <a href="/flow/privacy">Política de Privacidade</a></small></p>
<div id="google"></div><div id="confirm" hidden><p id="account"></p>
<label><input type="radio" name="scope" value="flow" checked> Somente os dados do Flow</label>
<label><input type="radio" name="scope" value="trevvos" id="full"> Conta Trevvos completa</label><p id="details"></p>
<label><input type="checkbox" id="agree"> Entendo que a exclusão é irreversível.</label><button id="delete" disabled>Excluir dados do Flow</button></div>
<div id="reauth"></div>
<p id="status" role="status" aria-live="polite">${valid ? "Carregando login Google…" : "Login temporariamente indisponível. Tente novamente mais tarde."}</p></main>
${
  valid
    ? `<script nonce="${nonce}" src="https://accounts.google.com/gsi/client" async></script><script nonce="${nonce}">
window.addEventListener("load", async () => {
 const el=(id)=>document.getElementById(id), status=el("status"), confirm=el("confirm"), button=el("delete"), agree=el("agree"), full=el("full"), details=el("details");
 let token=null, preview=null, busy=false;
 const request=async (path,method="GET",body,auth=null)=>{
  const response=await fetch(path,{method,headers:{...(body?{"Content-Type":"application/json"}:{}),...(auth?{"Authorization":"Bearer "+auth}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:"omit",cache:"no-store",redirect:"error"});
  if(!response.ok){const error=new Error("request failed");error.code=(await response.json().catch(()=>null))?.code;throw error;}
  return response.status===204?null:response.json();
 };
 const google_=async (target,text,callback)=>{
  const challenge=await request("/identity/auth/challenge","POST",{});
  google.accounts.id.initialize({client_id:${JSON.stringify(clientId)},nonce:challenge.nonce,auto_select:false,callback});
  google.accounts.id.renderButton(el(target),{theme:"outline",size:"large",text,locale:"pt-BR"});
 };
 const blocked=()=>full.checked&&preview.blockers.length>0;
 const render=()=>{
  button.textContent=full.checked?"Continuar para excluir a conta Trevvos":"Excluir dados do Flow";
  const owner=preview.blockers.find((b)=>b.code==="COMMERCE_SOLE_OWNER");
  details.textContent=!full.checked?"":owner?"Exclusão bloqueada: você é o único proprietário de "+owner.organizations.map((o)=>o.name).join(", ")+" no Commerce. Transfira a propriedade ou encerre a organização antes.":
   preview.blockers.length?"Exclusão bloqueada: esta conta opera o painel administrativo.":
   "Serão apagados os dados de: "+["Conta Trevvos",preview.products.flow&&"Flow",preview.products.kmone&&"KM One",preview.products.commerce&&"Commerce"].filter(Boolean).join(", ")+".";
  button.disabled=busy||!agree.checked||!token||blocked();
 };
 const finish=(text)=>{token=null;confirm.hidden=true;el("reauth").hidden=true;status.textContent=text;};
 try {
  await google_("google","signin_with",async (result)=>{
   if(token) return;
   try{status.textContent="Validando conta…";const signed=await request("/identity/auth/google","POST",{idToken:result.credential});const user=await request("/identity/me","GET",undefined,signed.accessToken);preview=await request("/identity/account/deletion-preview","GET",undefined,signed.accessToken);token=signed.accessToken;el("account").textContent="Conta: "+(user.email||user.displayName||"Google");el("google").hidden=true;confirm.hidden=false;status.textContent="Escolha o que excluir.";render();}
   catch{status.textContent="Não foi possível autenticar. Recarregue a página e tente novamente.";}
  });
  status.textContent="Entre com o Google para continuar.";
 } catch {status.textContent="Login indisponível. Recarregue e tente novamente.";}
 document.querySelectorAll("input").forEach((input)=>input.addEventListener("change",()=>{if(preview)render();}));
 const lock=()=>{busy=true;document.querySelectorAll("input").forEach((input)=>{input.disabled=true;});render();};
 button.addEventListener("click",async()=>{
  if(!token||!agree.checked||busy||blocked())return;
  lock();
  if(!full.checked){
   status.textContent="Excluindo dados do Flow…";
   try{await request("/v1/todo/account/delete","POST",{confirmation:"DELETE_FLOW_ACCOUNT"},token);await request("/identity/auth/logout","POST",{},token).catch(()=>{});finish("Dados do Flow excluídos. Você pode fechar esta página.");}
   catch{finish("Não foi possível confirmar a exclusão. Recarregue a página para tentar novamente.");}
   return;
  }
  try{
   await google_("reauth","continue_with",async (result)=>{
    if(!token) return;
    status.textContent="Excluindo conta Trevvos…";
    try{await request("/identity/account/delete","POST",{confirmation:"DELETE_TREVVOS_ACCOUNT",idToken:result.credential},token);finish("Conta Trevvos excluída. Você pode fechar esta página.");}
    catch(error){finish(error.code==="ACCOUNT_MISMATCH"?"A conta Google escolhida é diferente. Nada foi excluído. Recarregue a página.":error.code==="ACCOUNT_DELETION_BLOCKED"?"Exclusão bloqueada por uma pendência. Nada foi excluído. Recarregue a página.":"Não foi possível confirmar a exclusão. Recarregue a página para tentar novamente.");}
   });
   status.textContent="Última etapa: confirme com a mesma conta Google para excluir tudo.";
  }catch{finish("Não foi possível iniciar a confirmação. Nada foi excluído. Recarregue a página.");}
 });
});</script>`
    : ""
}
</body></html>`);
  }
}

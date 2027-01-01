const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;
const DEFAULT_ORIGIN = "https://api.trevvos.com.br";

export function isFlowInviteToken(token: string): boolean {
  return token.length === 32 && TOKEN_PATTERN.test(token);
}

export function flowInviteWebLink(token: string, configuredOrigin?: string): string {
  const origin = new URL(configuredOrigin?.trim() || DEFAULT_ORIGIN);
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("FLOW_PUBLIC_ORIGIN must be an HTTPS origin");
  }
  return new URL("/flow/invite/" + encodeURIComponent(token), origin).href;
}

export function renderFlowInvitePage(token: string, nonce: string): string {
  if (!isFlowInviteToken(token)) throw new Error("Invalid invite token");
  // Tokens are restricted to base64url before rendering; no list metadata is public.
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Convite | Trevvos Flow</title>
<style nonce="${nonce}">body{font:16px/1.6 system-ui,sans-serif;background:#071421;color:#f2f5f8;margin:0;padding:24px}main{max-width:520px;margin:48px auto;padding:24px;border:1px solid #32485c;border-radius:14px;background:#122333}h1{line-height:1.2}a{color:#76e9ca}a.open{display:inline-block;padding:12px 18px;background:#76e9ca;color:#06201b;border-radius:8px;font-weight:700;text-decoration:none}code{display:block;overflow-wrap:anywhere;padding:12px;background:#071421;border-radius:8px;user-select:all}</style>
</head><body><main><h1>Convite para Trevvos Flow</h1>
<p>Abra o aplicativo e entre com sua conta Google para aceitar este convite.</p>
<p><a class="open" href="todolistrevvos://todo/invite/${token}">Abrir Trevvos Flow</a></p>
<p>Se o aplicativo não abrir, copie o token abaixo e use a opção Entrar por token.</p><code>${token}</code>
<p>Ainda não tem o aplicativo? <a href="https://play.google.com/store/apps/details?id=com.lucasamaral.todolistrevvos" rel="noreferrer">Baixar na Google Play</a>.</p>
</main></body></html>`;
}

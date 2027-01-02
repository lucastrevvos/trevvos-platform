import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const callbackPath = '/commerce/channels/mercadolivre/oauth/callback';

export function settings(env: NodeJS.ProcessEnv) {
  const { ML_CLIENT_ID: id, ML_CLIENT_SECRET: secret, ML_REDIRECT_URI: redirect,
    ML_KEY_HEX: key } = env;
  if (env.ML_ENABLED !== 'true' || !id || !/^\d+$/.test(id) || !secret?.trim()
      || !redirect || !/^https:\/\/[a-z0-9.-]+\/commerce\/channels\/mercadolivre\/oauth\/callback$/.test(redirect)
      || !key || !/^[a-f0-9]{64}$/i.test(key)
      || key.toLowerCase() === env.JWT_ACCESS_SECRET?.toLowerCase()) return null;
  return { id, secret, redirect, key: Buffer.from(key, 'hex') };
}

export const nonce = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest();

export function seal(key: Buffer, purpose: string, data: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function unseal(key: Buffer, purpose: string, box: Buffer) {
  const cipher = createDecipheriv('aes-256-gcm', key, box.subarray(0, 12));
  cipher.setAAD(Buffer.from(purpose));
  cipher.setAuthTag(box.subarray(12, 28));
  return Buffer.concat([cipher.update(box.subarray(28)), cipher.final()]).toString('utf8');
}

type Settings = NonNullable<ReturnType<typeof settings>>;

export function authorizationUrl(config: Settings, state: string, verifier: string) {
  const url = new URL('https://auth.mercadolivre.com.br/authorization');
  url.search = new URLSearchParams({
    response_type: 'code', client_id: config.id, redirect_uri: config.redirect, state,
    code_challenge: digest(verifier).toString('base64url'), code_challenge_method: 'S256',
  }).toString();
  return url.href;
}

export async function exchange(config: Settings, code: string, verifier: string) {
  const response = await fetch('https://api.mercadolibre.com/oauth/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: config.id, client_secret: config.secret,
      redirect_uri: config.redirect, code, code_verifier: verifier,
    }),
  });
  if (!response.ok) throw new Error('Provider denied authorization');
  const data = await response.json() as Record<string, unknown>;
  const { access_token, refresh_token, expires_in, user_id } = data;
  if (typeof access_token !== 'string' || !access_token.trim()
    || typeof refresh_token !== 'string' || !refresh_token.trim()
    || typeof expires_in !== 'number' || !Number.isSafeInteger(expires_in)
    || expires_in <= 0 || expires_in > 31536000
    || !(typeof user_id === 'string' || Number.isSafeInteger(user_id))
    || !/^[1-9]\d{0,19}$/.test(String(user_id))) throw new Error('Invalid provider payload');
  return { seller: String(user_id), lifetime: expires_in, credentials: { access_token, refresh_token } };
}

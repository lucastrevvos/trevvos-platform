import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
} from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
const headers = { 'Cache-Control': 'private, no-store' };
const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { headers, status });
export async function POST(req: NextRequest) {
  const secret = process.env.KMONE_ADMIN_BFF_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return reply({}, 503);
  const origin = process.env.ADMIN_ORIGIN;
  const api = process.env.TREVVOS_API_ORIGIN;
  if (
    !api ||
    !origin ||
    !/^https:\/\/[a-z0-9.-]+(:\d+)?$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(
      api,
    )
  )
    return reply({}, 503);
  if (
    req.headers.get('origin') !== origin ||
    req.headers.get('content-type') !== 'application/json'
  )
    return reply({}, 403);
  if (Number(req.headers.get('content-length')) > 24000) return reply({}, 413);
  const secure = origin.startsWith('https://');
  if (!secure && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
    return reply({}, 503);
  if (
    secure &&
    (!api.startsWith('https://') ||
      req.headers.get('host') !== new URL(origin).host)
  )
    return reply({}, 403);
  if (process.env.ADMIN_CLOUD === '1' && !secure) return reply({}, 503);
  const cookie = secure ? '__Host-kmadmin' : 'kmadmin';
  const options = {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure,
    path: '/',
  };
  // Only sessions issued through this panel can be forwarded with its credential.
  const key = createHmac('sha256', Buffer.from(secret, 'hex'))
    .update('kmone-admin-v1:' + origin)
    .digest();
  const seal = (value: string) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
  };
  const unseal = (value?: string) => {
    if (!value) return;
    try {
      const buf = Buffer.from(value, 'base64url');
      const cipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
      cipher.setAuthTag(buf.subarray(12, 28));
      return Buffer.concat([
        cipher.update(buf.subarray(28)),
        cipher.final(),
      ]).toString('utf8');
    } catch {
      return;
    }
  };
  const token = unseal(req.cookies.get(cookie)?.value);
  const send = (path: string, body: unknown, access?: string) =>
    fetch(api + path, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
        ...(path.startsWith('/admin/kmone/')
          ? { 'X-Trevvos-Admin': secret }
          : {}),
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
      body: JSON.stringify(body),
    });
  const clear = (status: number) => {
    const res = reply({}, status);
    res.cookies.set(cookie, '', { ...options, maxAge: 0 });
    return res;
  };
  try {
    const stream = req.body?.getReader();
    if (!stream) return reply({}, 400);
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.length;
      if (size > 24000) {
        await stream.cancel();
        return reply({}, 413);
      }
      chunks.push(value);
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return reply({}, 400);
    }
    if (
      process.env.ADMIN_CLOUD === '1' &&
      ![
        'challenge',
        'login',
        'logout',
        'overview',
        'drivers',
        'profile',
      ].includes(body?.action)
    )
      return reply({}, 403);

    if (body?.action === 'logout') {
      if (token)
        await send('/identity/auth/logout', {}, token).catch(() => null);
      return clear(200);
    }
    if (body?.action === 'challenge') {
      const clientId = process.env.ADMIN_GOOGLE_CLIENT_ID;
      if (!clientId) return reply({}, 503);
      const response = await send('/identity/auth/challenge', {});
      if (!response.ok) return reply({}, response.status);
      const { nonce } = await response.json();
      if (typeof nonce !== 'string' || !nonce) return reply({}, 502);
      const res = reply({ clientId, nonce });
      res.cookies.set(cookie + '-nonce', nonce, { ...options, maxAge: 300 });
      return res;
    }
    if (body?.action === 'login') {
      const nonce = req.cookies.get(cookie + '-nonce')?.value;
      if (
        !nonce ||
        typeof body.idToken !== 'string' ||
        body.idToken.length > 16384
      )
        return reply({}, 400);
      // Browser binding only. Trevvos Identity verifies Google's signature and consumes the nonce.
      try {
        if (
          JSON.parse(
            Buffer.from(body.idToken.split('.')[1], 'base64url').toString(),
          ).nonce !== nonce
        )
          return reply({}, 401);
      } catch {
        return reply({}, 400);
      }
      const response = await send('/admin/kmone/login', {
        idToken: body.idToken,
      });
      if (!response.ok) return reply({}, response.status);
      const { accessToken, pending } = await response.json();
      if (pending === true) {
        const res = reply({ pending: true }, 202);
        res.cookies.set(cookie, '', { ...options, maxAge: 0 });
        res.cookies.set(cookie + '-nonce', '', { ...options, maxAge: 0 });
        return res;
      }
      if (!accessToken) return reply({}, 502);
      const probe = await send(
        '/admin/kmone/query',
        { action: 'overview' },
        accessToken,
      );
      if (!probe.ok) {
        await send('/identity/auth/logout', {}, accessToken).catch(() => null);
        return clear(probe.status);
      }
      const res = reply({});
      res.cookies.set(cookie, seal(accessToken), { ...options, maxAge: 900 });
      res.cookies.set(cookie + '-nonce', '', { ...options, maxAge: 0 });
      return res;
    }
    if (!token) return clear(401);
    const result = await send('/admin/kmone/query', body, token);
    if (result.status === 401) return clear(401);
    if (!result.ok) return reply({}, result.status);
    return reply(await result.json());
  } catch {
    return reply({}, 502);
  }
}

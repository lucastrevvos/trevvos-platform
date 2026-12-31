import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}
test(
  'built panel binds login to its own origin and keeps API credentials server-side',
  { timeout: 45000 },
  async (t) => {
    const secret = randomBytes(32).toString('hex');
    const nonce = randomBytes(32).toString('hex');
    const token = randomBytes(32).toString('hex');
    let loggedOut = false,
      expired = false,
      pending = true,
      denied = false;
    const requests = [];
    const api = createServer(async (req, res) => {
      let text = '';
      for await (const chunk of req) text += chunk;
      const body = JSON.parse(text);
      const path = req.url;
      requests.push({
        path,
        credential: req.headers['x-trevvos-admin'],
        bearer: req.headers.authorization,
        body,
      });
      const send = (status, payload = {}) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (path === '/identity/auth/challenge') return send(200, { nonce });
      if (path === '/admin/kmone/login' && pending)
        return send(200, { pending: true });
      if (path === '/admin/kmone/login')
        return send(200, {
          accessToken: token,
          refreshToken: 'private-refresh',
        });
      if (path === '/identity/auth/logout') {
        loggedOut = true;
        return send(204);
      }
      if (path === '/admin/kmone/query') {
        if (expired) return send(401);
        if (denied) return send(403);
        return send(200, { total: 4 });
      }
      send(404);
    });
    t.after(() => {
      api.closeAllConnections();
      api.close();
    });
    const apiPort = await listen(api);
    const reserve = createServer();
    const port = await listen(reserve);
    await new Promise((resolve) => reserve.close(resolve));
    const origin = 'http://127.0.0.1:' + port;
    const standalone = process.env.ADMIN_STANDALONE === '1';
    const child = spawn(
      process.execPath,
      standalone
        ? ['.next/standalone/server.js']
        : [
            'node_modules/next/dist/bin/next',
            'start',
            '-H',
            '127.0.0.1',
            '-p',
            String(port),
          ],
      {
        env: {
          ...process.env,
          PORT: String(port),
          HOSTNAME: '127.0.0.1',
          ADMIN_CLOUD: '0',
          NEXT_TELEMETRY_DISABLED: '1',
          ADMIN_ORIGIN: origin,
          TREVVOS_API_ORIGIN: 'http://127.0.0.1:' + apiPort,
          ADMIN_GOOGLE_CLIENT_ID: 'fixture',
          KMONE_ADMIN_BFF_SECRET: secret,
        },
        stdio: 'inherit',
      },
    );
    t.after(() => {
      child.kill();
    });
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw Error('Next exited');
      if (
        await fetch(origin)
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await delay(200);
    }
    const post = (body, cookie = '', site = origin) =>
      fetch(origin + '/api/admin', {
        method: 'POST',
        headers: { origin: site, 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      });
    assert.deepEqual(await (await fetch(origin + '/health')).json(), {
      status: 'ok',
    });
    const query = { action: 'overview' };
    assert.equal(
      (await post({ action: 'drivers', search: 'x'.repeat(25000) })).status,
      413,
    );

    assert.equal(
      (await post(query, '', 'https://example.invalid')).status,
      403,
    );
    assert.equal((await post(query, 'kmadmin=' + token)).status, 401);
    const challenge = await post({ action: 'challenge' });
    const nonceCookie = challenge.headers.getSetCookie()[0].split(';')[0];
    const login = (n) => ({
      action: 'login',
      idToken:
        'test.' +
        Buffer.from(JSON.stringify({ nonce: n })).toString('base64url') +
        '.fixture',
    });
    assert.equal((await post(login('wrong'), nonceCookie)).status, 401);
    assert.equal(requests.length, 1);
    const enrolled = await post(login(nonce), nonceCookie);
    assert.equal(enrolled.status, 202);
    assert.deepEqual(await enrolled.json(), { pending: true });
    assert.match(enrolled.headers.getSetCookie()[0], /Max-Age=0/i);
    pending = false;
    const auth = await post(login(nonce), nonceCookie);
    assert.equal(auth.status, 200);
    const cookies = auth.headers.getSetCookie();
    assert.match(cookies[0], /HttpOnly/i);
    assert.match(cookies[0], /SameSite=strict/i);
    const raw = JSON.stringify(cookies) + (await auth.text());
    for (const value of [secret, token, 'private-refresh'])
      assert.equal(raw.includes(value), false);
    const cookie = cookies[0].split(';')[0];
    assert.equal((await post(query, cookie + 'altered')).status, 401);
    const result = await post(query, cookie);
    assert.match(result.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await result.json(), { total: 4 });
    expired = true;
    const invalid = await post(query, cookie);
    assert.equal(invalid.status, 401);
    assert.match(invalid.headers.getSetCookie()[0], /Max-Age=0/i);
    expired = false;
    assert.equal((await post({ action: 'logout' }, cookie)).status, 200);
    assert.equal(loggedOut, true);
    denied = true;
    loggedOut = false;
    const blocked = await post(login(nonce), nonceCookie);
    assert.equal(blocked.status, 403);
    assert.equal(loggedOut, true);
    for (const item of requests) {
      if (item.path === '/admin/kmone/query') {
        assert.equal(item.credential === secret, true);
        assert.equal(item.bearer === 'Bearer ' + token, true);
      } else if (item.path === '/admin/kmone/login')
        assert.equal(item.credential === secret, true);
      else assert.equal(item.credential, undefined);
    }
  },
);

test(
  'cloud accepts only the configured HTTPS host and rejects finance before contacting Identity',
  { timeout: 35000 },
  async (t) => {
    const server = createServer();
    const port = await listen(server);
    await new Promise((resolve) => server.close(resolve));
    const origin = 'https://127.0.0.1:' + port;
    const child = spawn(
      process.execPath,
      process.env.ADMIN_STANDALONE === '1'
        ? ['.next/standalone/server.js']
        : [
            'node_modules/next/dist/bin/next',
            'start',
            '-H',
            '127.0.0.1',
            '-p',
            String(port),
          ],
      {
        env: {
          ...process.env,
          HOSTNAME: '127.0.0.1',
          PORT: String(port),
          NEXT_TELEMETRY_DISABLED: '1',
          ADMIN_CLOUD: '1',
          ADMIN_ORIGIN: origin,
          TREVVOS_API_ORIGIN: 'https://example.invalid',
          KMONE_ADMIN_BFF_SECRET: randomBytes(32).toString('hex'),
        },
        stdio: 'inherit',
      },
    );
    t.after(() => child.kill());
    const url = origin.replace('https:', 'http:');
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw Error('Next exited');
      if (
        await fetch(url + '/health')
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await delay(200);
    }
    const post = (action, source = origin) =>
      fetch(url + '/api/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: source },
        body: JSON.stringify({ action }),
      });
    assert.equal((await post('finance')).status, 403);
    assert.equal(
      (await post('drivers', 'https://example.invalid')).status,
      403,
    );
    const res = await post('drivers');
    assert.equal(res.status, 401);
    assert.match(res.headers.get('set-cookie'), /__Host-kmadmin=.*Secure/i);
    assert.match(res.headers.get('cache-control'), /no-store/);
  },
);

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CALLBACK, PORTS, checkSecret } from './qa.mjs';
import { EXCEPTION, create, createStore, execute, isNewGrant, parseOptions, requestSeller } from './test-seller.mjs';

// Another port, so this file can run at the same time as the launcher tests.
PORTS.callback = 20443;
const windows = { skip: process.platform !== 'win32' };
const options = parseOptions(['create', '--ml-client-id', '123']);
const seller = { id: 987654321, nickname: 'TESTXYZ', password: 'qa-password', email: 'test@example.com', site_status: 'active' };
const resolveHost = async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); };

function memoryStore() {
  const state = { marker: false, saved: undefined };
  return {
    state,
    prepare() { if (state.marker) throw new Error('already requested'); },
    requested() { assert.equal(state.marker, false); state.marker = true; },
    refused() { state.marker = false; },
    save(value) { state.saved = value; },
  };
}

const issued = { access_token: 'qa-access', user_id: 555, scope: 'write' };

/** Fake provider. Any address or method outside the procedure fails the test. */
function provider({ create: reply = () => Response.json(seller, { status: 201 }), created = new Date(), revoke = 200, token, grants, clientId = '123' } = {}) {
  const calls = [];
  const routes = {
    'POST /oauth/token': token ?? (() => Response.json(issued)),
    'GET /users/555/applications': grants ?? (() => Response.json([{ app_id: clientId, date_created: created.toISOString() }], { headers: { date: new Date().toUTCString() } })),
    'POST /users/test_user': reply,
    [`DELETE /users/555/applications/${clientId}`]: () => Response.json({}, { status: revoke }),
  };
  const request = async (url, init) => {
    assert.ok(url.startsWith('https://api.mercadolibre.com/'), url);
    const name = `${init.method} ${url.slice('https://api.mercadolibre.com'.length)}`;
    assert.ok(routes[name], name);
    assert.equal(init.redirect, 'error');
    calls.push({ name, init });
    return routes[name]();
  };
  return { request, calls, names: () => calls.map(({ name }) => name) };
}

/** Plays the person in the browser and returns to the callback. */
function browser(answer = (state) => `?code=qa-code&state=${state}`, closesAtOnce = false) {
  const seen = { closed: false, responses: [] };
  const visit = (path) => new Promise((done, fail) => httpsRequest(
    { host: '127.0.0.1', port: PORTS.callback, agent: false, path: CALLBACK + path, rejectUnauthorized: false },
    (response) => response.resume().once('end', () => done([response.statusCode, response.headers.location])),
  ).once('error', fail).end());
  const open = ({ url }) => {
    seen.url = new URL(url);
    let finish;
    const closed = new Promise((done) => { finish = done; });
    (async () => {
      const state = seen.url.searchParams.get('state');
      seen.responses.push(await visit('?code=qa-code&state=wrong'));
      const path = answer(state);
      if (path === undefined) return finish();
      if (path === null) return undefined;
      seen.responses.push(await visit(path));
      if (closesAtOnce) finish();
    })();
    return { closed, async close() { seen.closed = true; finish(); } };
  };
  return { open, seen };
}

function person({ CREATE = true, REVOKE = true } = {}) {
  const seen = { screen: [], questions: [] };
  const answers = { CREATE, REVOKE };
  return {
    seen,
    askSecret: async () => 'qa-client-secret',
    confirm: async (question, word) => { seen.questions.push(word); return answers[word]; },
    show: async (lines) => { seen.screen.push(...lines); },
  };
}

async function run({ ui = person(), api = provider(), tab = browser(), store = memoryStore(), clientId = '123' } = {}) {
  const output = [];
  const error = await create({ ...options, clientId }, { ui, store, request: api.request, resolveHost, limit: 5000, open: tab.open, log: (line) => output.push(line) })
    .then(() => undefined, (reason) => reason);
  return { error, ui, api, tab, store, text: [...output, error?.message ?? ''].join('\n') };
}

const secrets = /qa-code|qa-access|qa-refresh|qa-client-secret|qa-password|987654321|TESTXYZ|555/;

test('refuses invalid options', () => {
  for (const argv of [[], ['create'], ['create', '--ml-client-id', 'x'], ['show', 'extra'], ['create', '--ml-client-id', '1', '--host', 'localhost'],
    ['create', '--ml-client-id', '1', '--secret', 'x']]) assert.throws(() => parseOptions(argv), undefined, argv.join(' '));
});

test('creates one seller and removes the new authorization', windows, async () => {
  const { error, ui, api, tab, store, text } = await run();
  assert.equal(error, undefined);
  assert.deepEqual(api.names(), [
    'POST /oauth/token', 'GET /users/555/applications', 'POST /users/test_user', 'DELETE /users/555/applications/123',
  ]);
  assert.equal(api.calls[2].init.body, '{"site_id":"MLB"}');
  assert.equal(api.calls[2].init.headers.Authorization, 'Bearer qa-access');
  assert.equal(tab.seen.url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(tab.seen.url.searchParams.get('redirect_uri'), options.redirect);
  assert.deepEqual(tab.seen.url.searchParams.getAll('scope'), ['write']);
  assert.doesNotMatch(text, /MAY REMAIN/);
  assert.deepEqual(tab.seen.responses, [[400, undefined], [303, CALLBACK]]);
  assert.ok(tab.seen.closed);
  assert.equal(store.state.saved.password, 'qa-password');
  assert.ok(ui.seen.screen.includes('password: qa-password'));
  assert.doesNotMatch(text, secrets);
});

test('asks nothing of the provider without a completed authorization', windows, async () => {
  const interrupt = () => { process.emit('SIGINT'); return null; };
  for (const answer of [() => undefined, interrupt, (state) => `?error=access_denied&state=${state}`]) {
    const { error, api, tab, store, text } = await run({ tab: browser(answer) });
    assert.match(error.message, /not completed/);
    assert.deepEqual(api.names(), []);
    assert.ok(tab.seen.closed);
    assert.equal(store.state.marker, false);
    assert.match(text, /MAY REMAIN/);
  }
  const closed = browser();
  const { text } = await run({ tab: { ...closed, open: () => { throw new Error('no browser'); } } });
  assert.doesNotMatch(text, /MAY REMAIN/, 'nothing could be authorized');
});

test('stops and points to the authorization unless the token has exactly the minimum scope', windows, async () => {
  const replies = {
    lost: [() => { throw new Error('socket closed qa-code'); }, /valid token \(no answer: other network failure\)/],
    reset: [() => { throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } }); }, /no answer: ECONNRESET/],
    hostileNetwork: [() => { throw new TypeError('x', { cause: { code: 'qa-client-secret' } }); }, /no answer: other network failure/],
    timeout: [() => { throw new DOMException('qa-code', 'TimeoutError'); }, /no answer: timeout/],
    client: [() => Response.json({ error: 'invalid_client', message: 'qa-client-secret' }, { status: 400 }), /\(HTTP 400, invalid_client\)/],
    grant: [() => Response.json({ error: 'invalid_grant', message: 'qa-code' }, { status: 400 }), /\(HTTP 400, invalid_grant\)/],
    unknownCode: [() => Response.json({ error: 'qa-access' }, { status: 403 }), /\(HTTP 403, code not recognized\)/],
    page: [() => new Response('<html>qa-code</html>', { status: 403 }), /\(HTTP 403, answer is not JSON\)/],
    empty: [() => new Response('', { status: 200 }), /\(HTTP 200, answer is not JSON\)/],
    incomplete: [() => Response.json({ ...issued, access_token: undefined }), /\(HTTP 200, without a valid access_token\)/],
    absent: [() => Response.json({ ...issued, scope: undefined }), /granted: not informed/],
    blank: [() => Response.json({ ...issued, scope: ' ' }), /granted: not informed/],
    other: [() => Response.json({ ...issued, scope: 'read' }), /granted: read\)/],
    excessive: [() => Response.json({ ...issued, scope: 'offline_access read write' }), /granted: offline_access read write\)/],
    offline: [() => Response.json({ ...issued, refresh_token: 'qa-refresh' }), /with offline access/],
    hostile: [() => Response.json({ ...issued, scope: 'write \u001b[2J' }), /granted: write\)/],
  };
  for (const [name, [token, message]] of Object.entries(replies)) {
    const { error, api, store, ui, text } = await run({ api: provider({ token }) });
    assert.match(error.message, message, name);
    assert.match(text, /No test seller was requested/, name);
    assert.match(text, /MAY REMAIN\. Nothing was removed automatically/, name);
    assert.doesNotMatch(text, secrets, name);
    assert.doesNotMatch(text, /\u001b/, name);
    assert.deepEqual(api.names(), ['POST /oauth/token'], name);
    assert.deepEqual(ui.seen.questions, [], name);
    assert.equal(store.state.marker, false, name);
  }
});

// The answer of the real attempt, with fictitious tokens.
const observed = 'offline_access read urn:global:admin:info:/read-only urn:global:admin:info:/read-write urn:global:admin:oauth:/read-only urn:global:admin:oauth:/read-write urn:global:admin:users:/read-only write';
const excepted = (scope, clientId = EXCEPTION.clientId) => run({
  clientId, api: provider({ clientId, token: () => Response.json({ ...issued, scope, refresh_token: 'qa-refresh' }) }),
});

test('accepts the exact set that the owner accepted and drops the refresh token', windows, async () => {
  const { error, api, store, ui, text, tab } = await excepted(observed);
  assert.equal(error, undefined);
  assert.equal(tab.seen.url.searchParams.get('scope'), 'write', 'the request stays minimal');
  assert.match(text, /exactly the set accepted on Issue #68/);
  assert.deepEqual(api.names(), [
    'POST /oauth/token', 'GET /users/555/applications', 'POST /users/test_user', `DELETE /users/555/applications/${EXCEPTION.clientId}`,
  ], 'one creation and no other administrative call');
  assert.ok(!api.calls.some(({ init }) => /qa-refresh|refresh_token/.test(JSON.stringify(init.headers) + String(init.body ?? ''))));
  assert.doesNotMatch(JSON.stringify([store.state, ui.seen]), /qa-refresh|qa-access/);
  assert.doesNotMatch(text, secrets);
});

test('refuses any other set, even one close to the accepted exception', windows, async () => {
  const cases = {
    'without write': [observed.replace(/ write$/, '')],
    'unknown extra': [`${observed} urn:global:admin:users:/read-write`],
    'write replaced': [observed.replace(/ write$/, ' writes')],
    'one missing': [observed.replace('read ', '')],
    'repeated instead of missing': [observed.replace('read ', 'write ')],
    'another application': [observed, '123'],
  };
  for (const [name, args] of Object.entries(cases)) {
    const { error, api, store, text } = await excepted(...args);
    assert.match(error.message, /neither exactly "write" nor the accepted exception/, name);
    assert.match(text, /MAY REMAIN/, name);
    assert.deepEqual(api.names(), ['POST /oauth/token'], name);
    assert.equal(store.state.marker, false, name);
    assert.doesNotMatch(text, secrets, name);
  }
});

test('survives Ctrl+C after the consent and requests nothing', windows, async () => {
  const before = process.listenerCount('SIGINT');
  const interrupting = (reply) => () => {
    assert.ok(process.listenerCount('SIGINT') > before, 'Ctrl+C would end the process here');
    process.emit('SIGINT');
    return reply();
  };
  const application = () => Response.json([{ app_id: '123', date_created: new Date().toISOString() }], { headers: { date: new Date().toUTCString() } });
  for (const api of [
    provider({ token: interrupting(() => Response.json(issued)) }),
    provider({ grants: interrupting(application) }),
    provider({ grants: interrupting(() => { throw new Error('lost'); }) }),
  ]) {
    const { error, store, ui, text } = await run({ api });
    assert.match(error.message, /Cancelled\. No test seller was requested/);
    assert.ok(!api.names().includes('POST /users/test_user'));
    assert.ok(!ui.seen.questions.includes('CREATE'));
    assert.match(text, /authorization was kept|authorization removed/);
    assert.equal(store.state.marker, false);
    assert.equal(process.listenerCount('SIGINT'), before);
  }
});

test('keeps the authorization when the window closes right after it', windows, async () => {
  const { error, store } = await run({ tab: browser(undefined, true) });
  assert.equal(error, undefined);
  assert.equal(store.state.saved.nickname, 'TESTXYZ');
});

test('creates nothing without confirmation and still offers the removal', windows, async () => {
  const { error, api, store } = await run({ ui: person({ CREATE: false }) });
  assert.match(error.message, /Cancelled/);
  assert.ok(!api.names().includes('POST /users/test_user'));
  assert.ok(api.names().includes('DELETE /users/555/applications/123'));
  assert.equal(store.state.marker, false);
});

test('keeps an authorization that is older, unproven or not confirmed', windows, async () => {
  const old = await run({ api: provider({ created: new Date(Date.now() - 864e5) }) });
  assert.equal(old.error, undefined);
  assert.deepEqual(old.ui.seen.questions, ['CREATE']);
  const kept = await run({ ui: person({ REVOKE: false }) });
  for (const { api, text } of [old, kept]) {
    assert.ok(!api.names().some((name) => name.startsWith('DELETE')));
    assert.match(text, /authorization was kept/);
  }
  const failed = await run({ api: provider({ revoke: 500 }) });
  assert.match(failed.text, /NOT removed/);
  assert.ok(failed.error);
  for (const reply of [async () => { throw new Error('network'); }, async () => Response.json({}), async () => Response.json([{ app_id: '123' }])]) {
    assert.equal(await isNewGrant(reply, { token: 't', userId: '555' }, '123', () => 0), false);
  }
});

test('never repeats a request with an unknown result', async () => {
  const unknown = [
    () => { throw new Error('socket closed qa-access'); }, () => new Response('bad gateway', { status: 502 }), () => new Response('', { status: 408 }),
    () => new Response('not json', { status: 201 }), () => Response.json({ id: 1, nickname: 'x' }, { status: 201 }),
  ];
  for (const reply of unknown) {
    const api = provider({ create: reply });
    const store = memoryStore();
    await assert.rejects(requestSeller(api.request, 'qa-access', store), (error) => /UNKNOWN/.test(error.message) && !secrets.test(error.message));
    assert.equal(api.calls.length, 1);
    assert.equal(store.state.marker, true);
  }
  for (const status of [400, 401, 403, 429]) {
    const store = memoryStore();
    await assert.rejects(requestSeller(provider({ create: () => Response.json({}, { status }) }).request, 't', store), /refused/);
    assert.equal(store.state.marker, false);
  }
});

test('shows the password even when it cannot be saved', windows, async () => {
  const store = { ...memoryStore(), save() { throw new Error('disk'); } };
  const { error, ui, text } = await run({ store });
  assert.match(error.message, /not saved/);
  assert.ok(ui.seen.screen[0].startsWith('NOT SAVED') && ui.seen.screen.includes('password: qa-password'));
  assert.doesNotMatch(text, secrets);
});

test('protects the credentials on disk and blocks a second request', windows, async (context) => {
  const folder = mkdtempSync(join(tmpdir(), 'trevvos-seller-test-'));
  context.after(() => rmSync(folder, { recursive: true }));
  const store = createStore(folder);
  assert.throws(() => store.load(), /no saved credentials/);
  store.prepare();
  store.requested();
  assert.throws(() => store.requested());
  assert.throws(() => createStore(folder).prepare(), /already requested/);
  store.save({ nickname: 'TESTXYZ', password: 'qa-pássword' });
  const file = readFileSync(join(folder, 'test-seller.protected'));
  assert.ok(!file.includes('TESTXYZ') && !file.includes('qa-p'));
  assert.doesNotMatch(readFileSync(join(folder, 'test-seller.json'), 'utf8'), secrets);
  store.refused();
  assert.ok(!existsSync(join(folder, 'test-seller.json')));
  assert.throws(() => store.prepare(), /already requested/, 'saved credentials also block');

  const screen = [];
  context.mock.method(console, 'error', () => {});
  assert.equal(await execute(['show'], { store, ui: { show: async (lines) => screen.push(...lines) } }), 0);
  assert.deepEqual(screen, ['nickname: TESTXYZ', 'password: qa-pássword']);
});

test('refuses a secret with invisible characters before the browser opens', windows, async () => {
  assert.equal(checkSecret(' abcDEF123 '), 'abcDEF123');
  for (const value of ['', ' ', '\u0016', 'abc\u001b[A', 'abc def', 'ábc']) assert.throws(() => checkSecret(value), undefined, JSON.stringify(value));
  const { error, api, tab, text } = await run({ ui: { ...person(), askSecret: async () => '\u0016' } });
  assert.match(error.message, /right mouse button/);
  assert.equal(tab.seen.url, undefined);
  assert.deepEqual(api.names(), []);
  assert.doesNotMatch(text, /MAY REMAIN/);
});

test('ends without the crash of Node on Windows after a failed request', windows, async (context) => {
  // Sample from nodejs/node#56645: with process.exit() it crashes in the affected versions.
  const server = createServer((request, response) => response.writeHead(302, { Location: '/' }).end());
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  context.after(() => { server.closeAllConnections(); server.close(); });
  const source = `import { endProcess } from ${JSON.stringify(new URL('./qa.mjs', import.meta.url).href)};
    try { await fetch('http://127.0.0.1:${server.address().port}/'); } catch {}
    endProcess(1);`;
  const results = await Promise.all([1, 2, 3].map(() => new Promise((done) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', source]);
    let errors = '';
    child.stderr.on('data', (chunk) => { errors += chunk; });
    child.once('close', (code) => done([code, errors]));
  })));
  assert.deepEqual(results, [[1, ''], [1, ''], [1, '']]);
});

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CALLBACK, PORTS } from './qa.mjs';
import { create, createStore, execute, isNewGrant, parseOptions, requestSeller } from './test-seller.mjs';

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

/** Fake provider. Any address or method outside the procedure fails the test. */
function provider({ create: reply = () => Response.json(seller, { status: 201 }), created = new Date(), revoke = 200, token = 200 } = {}) {
  const calls = [];
  const routes = {
    'POST /oauth/token': () => Response.json({ access_token: 'qa-access', refresh_token: 'qa-refresh', user_id: 555 }, { status: token }),
    'GET /users/555/applications': () => Response.json([{ app_id: '123', date_created: created.toISOString() }], { headers: { date: new Date().toUTCString() } }),
    'POST /users/test_user': reply,
    'DELETE /users/555/applications/123': () => Response.json({}, { status: revoke }),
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

async function run({ ui = person(), api = provider(), tab = browser(), store = memoryStore() } = {}) {
  const output = [];
  const error = await create(options, { ui, store, request: api.request, resolveHost, limit: 5000, open: tab.open, log: (line) => output.push(line) })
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
  assert.deepEqual(tab.seen.responses, [[400, undefined], [303, CALLBACK]]);
  assert.ok(tab.seen.closed);
  assert.equal(store.state.saved.password, 'qa-password');
  assert.ok(ui.seen.screen.includes('password: qa-password'));
  assert.doesNotMatch(text, secrets);
});

test('asks nothing of the provider without a completed authorization', windows, async () => {
  const interrupt = () => { process.emit('SIGINT'); return null; };
  for (const answer of [() => undefined, interrupt, (state) => `?error=access_denied&state=${state}`]) {
    const { error, api, tab, store } = await run({ tab: browser(answer) });
    assert.match(error.message, /not completed/);
    assert.deepEqual(api.names(), []);
    assert.ok(tab.seen.closed);
    assert.equal(store.state.marker, false);
  }
  const { error, api } = await run({ api: provider({ token: 400 }) });
  assert.match(error.message, /did not issue a token/);
  assert.deepEqual(api.names(), ['POST /oauth/token']);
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

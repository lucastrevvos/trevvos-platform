import assert from 'node:assert/strict';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { X509Certificate } from 'node:crypto';
import {
  CALLBACK, applicationEnvironment, assertCertificate, assertPrivateHost, browserArguments, callbackHandler,
  certificate, execute, logLine, openBrowser, parseOptions, stopAll,
} from './qa.mjs';

const ids = ['--google-client-id', 'qa-1.apps.googleusercontent.com', '--ml-client-id', '123'];

test('builds the redirect that the backend accepts', () => {
  const { redirect } = parseOptions(['check', 'tc-008']);
  assert.equal(redirect, 'https://commerce-qa.test' + CALLBACK);
  // Same expression as settings() in mercado-livre.ts: no port, query or upper case.
  assert.match(redirect, /^https:\/\/[a-z0-9.-]+\/commerce\/channels\/mercadolivre\/oauth\/callback$/);
});

test('refuses unknown commands, hosts and identifiers', () => {
  for (const argv of [
    [], ['run', 'tc-008'], ['check'], ['probe', 'tc-008'], ['check', 'tc-008', 'extra'], ['check', 'tc-008', '--host', 'a b'],
    ['check', 'tc-008', '--host', 'qa.test:8443'], ['check', 'tc-008', '--host', 'x/y'], ['check', 'tc-008', '--host', 'localhost'], ['start', 'tc-008'],
    ['start', 'tc-008', ...ids.slice(0, 2)], ['start', 'tc-008', ...ids.slice(0, 3), 'abc'],
  ]) assert.throws(() => parseOptions(argv), undefined, argv.join(' '));
  assert.throws(() => parseOptions(['start', 'tc-008', ...ids, '--ml-client-secret', 'x']));
  assert.equal(parseOptions(['start', 'tc-008', ...ids]).ml, '123');
  assert.equal(parseOptions(['probe']).host, 'commerce-qa.test');
});

test('accepts only a host that leads nowhere or exactly to the callback address', async () => {
  const resolving = (...addresses) => async () => addresses.map((address) => ({ address }));
  const failing = (code) => async () => { throw Object.assign(new Error(code), { code }); };
  await assertPrivateHost('qa.test', failing('ENOTFOUND'));
  await assertPrivateHost('qa.test', resolving('127.0.0.1'));
  for (const addresses of [
    [], ['::1'], ['127.0.0.2'], ['::1', '127.0.0.1'], ['10.0.0.5'], ['127.0.0.1', '203.0.113.9'],
  ]) await assert.rejects(assertPrivateHost('qa.test', resolving(...addresses)), /another address/, addresses.join());
  // An unreachable resolver does not prove that the name is private.
  await assert.rejects(assertPrivateHost('qa.test', failing('EAI_AGAIN')), /Could not verify/);
});

test('limits the browser to the callback host and to this key', () => {
  const [first, second] = [certificate('qa.test'), certificate('qa.test')]
    .map(({ cert }) => browserArguments({ host: 'qa.test', cert, profile: 'P', url: 'https://qa.test/' }));
  assert.ok(first.includes('--host-resolver-rules=MAP qa.test 127.0.0.1'));
  assert.ok(first.includes('--user-data-dir=P') && first.includes('--no-proxy-server'));
  const pin = (args) => args.find((arg) => arg.startsWith('--ignore-certificate-errors-spki-list='));
  assert.match(pin(first), /=[A-Za-z0-9+/]{43}=$/);
  assert.notEqual(pin(first), pin(second));
  assert.ok(!first.some((arg) => /^--(ignore-certificate-errors|disable-web-security)$/.test(arg)));
});

test('does not inherit credentials from the terminal', () => {
  process.env.OPENAI_API_KEY = process.env.KMONE_ADMIN_ENABLED = 'inherited';
  const input = { url: 'postgres://local', google: 'g', ml: '1', secret: 's', redirect: 'r' };
  const [first, second] = [applicationEnvironment(input), applicationEnvironment(input)];
  assert.ok(!JSON.stringify(first).includes('inherited'));
  assert.match(first.ML_KEY_HEX, /^[a-f0-9]{64}$/);
  assert.notEqual(first.ML_KEY_HEX, first.JWT_ACCESS_SECRET);
  assert.notEqual(first.ML_KEY_HEX, second.ML_KEY_HEX);
});

test('logs the route and status without OAuth data or identifiers', () => {
  const id = '11111111-2222-4333-8444-555555555555';
  assert.equal(logLine('GET', CALLBACK + '?code=SECRET&state=SECRET', 200), `GET ${CALLBACK} 200`);
  assert.equal(logLine('POST', `/commerce/organizations/${id}/channels/mercadolivre/complete`, 200),
    'POST /commerce/organizations/:id/channels/mercadolivre/complete 200');
  assert.equal(logLine('GET', '/a%0Ab', 404), 'GET (other) 404');
});

test('serves only the callback over HTTPS', () => {
  const seen = [];
  const handler = callbackHandler((request) => seen.push(request.url));
  const respond = (method, url) => {
    let status;
    const response = { writeHead: (code) => { status = code; return response; }, end() {} };
    handler({ method, url }, response);
    return status;
  };
  assert.equal(respond('GET', CALLBACK + '?code=x'), undefined);
  assert.deepEqual(seen, [CALLBACK + '?code=x']);
  for (const [method, url] of [['POST', CALLBACK], ['GET', '/'], ['GET', CALLBACK + '/x'], ['GET', '/identity/me']]) {
    assert.equal(respond(method, url), 404, method + url);
  }
});

test('creates a short-lived certificate for the host', () => {
  const { cert } = certificate('commerce-qa.test');
  const parsed = new X509Certificate(cert);
  assert.equal(parsed.checkHost('commerce-qa.test'), 'commerce-qa.test');
  assert.ok(Date.parse(parsed.validTo) - Date.now() < 3 * 864e5);
});

const profiles = () => readdirSync(tmpdir()).filter((name) => name.startsWith('trevvos-commerce-qa-')).sort();
const missing = async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); };
const denied = async () => { throw Object.assign(new Error('EPERM: secret path'), { code: 'EPERM' }); };
// Node refuses the browser flags and exits at once, which stands for a browser being closed.
const closing = { executable: process.execPath };
const listening = () => new Promise((done) => {
  const socket = connect(443, '127.0.0.1', () => { socket.destroy(); done(true); }).once('error', () => done(false));
});

test('opens the browser only with a current certificate for exactly this host', () => {
  const { cert } = certificate('qa.test');
  assertCertificate(cert, 'qa.test');
  const before = profiles();
  for (const host of ['other.test', 'sub.qa.test', 'test']) {
    assert.throws(() => openBrowser({ host, cert, url: 'https://qa.test/' }, closing), /not valid only for/, host);
  }
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 3 * 864e5 });
  try {
    assert.throws(() => assertCertificate(cert, 'qa.test'), /not valid only for/);
  } finally {
    mock.timers.reset();
  }
  assert.deepEqual(profiles(), before, 'no profile is created');
});

test('tries to stop everything and reports each failure without details', async () => {
  const stopped = [];
  const steps = {
    first: () => { throw new Error('postgres://secret'); },
    second: async () => { stopped.push('second'); },
    third: () => new Promise(() => {}),
    fourth: async () => { stopped.push('fourth'); },
  };
  await assert.rejects(stopAll(steps, 50), (error) => {
    assert.match(error.message, /first did not stop[\s\S]*third did not stop/);
    assert.doesNotMatch(error.message, /secret|second|fourth/);
    return true;
  });
  assert.deepEqual(stopped, ['second', 'fourth']);
  await stopAll({ second: steps.second });
});

test('removes the browser profile, or says that it remains', async () => {
  const { cert } = certificate('qa.test');
  const target = { host: 'qa.test', cert, url: 'https://qa.test/' };
  const normal = openBrowser(target, closing);
  assert.ok(existsSync(normal.profile));
  await normal.close();
  assert.ok(!existsSync(normal.profile));

  const failing = openBrowser(target, { ...closing, remove: denied });
  try {
    await assert.rejects(failing.close(), (error) => /was NOT removed/.test(error.message) && !/secret|[\\/]/.test(error.message));
    assert.ok(existsSync(failing.profile));
  } finally {
    rmSync(failing.profile, { recursive: true, force: true });
  }
});

test('ends the probe with an error when the profile remains', { skip: process.platform !== 'win32' }, async (context) => {
  const log = context.mock.method(console, 'log', () => {});
  const error = context.mock.method(console, 'error', () => {});
  const text = (spy) => spy.mock.calls.map((call) => call.arguments.join(' ')).join('\n');
  const before = profiles();

  assert.equal(await execute(['probe'], { resolveHost: missing, browser: closing }), 0);
  assert.match(text(log), /profile was removed/);
  assert.equal(text(error), '');
  assert.deepEqual(profiles(), before);

  log.mock.resetCalls();
  try {
    assert.equal(await execute(['probe'], { resolveHost: missing, browser: { ...closing, remove: denied } }), 1);
    assert.match(text(error), /was NOT removed/);
    assert.doesNotMatch(text(error), /secret|EPERM/);
    assert.doesNotMatch(text(log), /was removed/);
    assert.equal(await listening(), false, 'the callback stops anyway');
  } finally {
    for (const name of profiles().filter((entry) => !before.includes(entry))) rmSync(join(tmpdir(), name), { recursive: true });
  }

  log.mock.resetCalls();
  error.mock.resetCalls();
  assert.equal(await execute(['probe'], { resolveHost: missing, browser: { executable: join(tmpdir(), 'missing.exe') } }), 1);
  assert.match(text(error), /browser did not open/);
  assert.doesNotMatch(text(log), /was removed/);
  assert.equal(await listening(), false);
  assert.deepEqual(profiles(), before);
});

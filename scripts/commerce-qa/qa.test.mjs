import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { X509Certificate } from 'node:crypto';
import {
  CALLBACK, applicationEnvironment, assertCertificate, assertPrivateHost, browserArguments, callbackHandler,
  certificate, execute, logLine, openBrowser, parseOptions, startWeb, stopAll, webEnvironment,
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

/**
 * Points the temporary directory to a new one, used only by the caller. Other sessions keep theirs.
 * The end is not recursive on purpose: anything left there is a failure to report, not to delete.
 */
function ownTemp() {
  const own = mkdtempSync(join(tmpdir(), 'trevvos-qa-test-'));
  const names = ['TEMP', 'TMP', 'TMPDIR'];
  const previous = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = own;
  return {
    own,
    dispose() {
      names.forEach((name, index) => {
        if (previous[index] === undefined) delete process.env[name];
        else process.env[name] = previous[index];
      });
      rmdirSync(own);
    },
  };
}
const missing = async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); };
/** Refuses the removal and remembers the exact profile, the only path a test may delete. */
function denied() {
  const refused = [];
  return {
    async remove(profile) {
      refused.push(profile);
      throw Object.assign(new Error('EPERM: secret path'), { code: 'EPERM' });
    },
    clean() {
      for (const profile of refused) rmSync(profile, { recursive: true });
      return refused.length;
    },
  };
}
// Node refuses the browser flags and exits at once, which stands for a browser being closed.
const closing = { executable: process.execPath };
const listening = (port = 443) => new Promise((done) => {
  const socket = connect(port, '127.0.0.1', () => { socket.destroy(); done(true); }).once('error', () => done(false));
});

test('opens the browser only with a current certificate for exactly this host', (context) => {
  context.after(ownTemp().dispose); // fails if a profile was created
  const { cert } = certificate('qa.test');
  assertCertificate(cert, 'qa.test');
  for (const host of ['other.test', 'sub.qa.test', 'test']) {
    assert.throws(() => openBrowser({ host, cert, url: 'https://qa.test/' }, closing), /not valid only for/, host);
  }
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 3 * 864e5 });
  try {
    assert.throws(() => assertCertificate(cert, 'qa.test'), /not valid only for/);
  } finally {
    mock.timers.reset();
  }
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

test('removes the browser profile, or says that it remains', async (context) => {
  context.after(ownTemp().dispose);
  const { cert } = certificate('qa.test');
  const target = { host: 'qa.test', cert, url: 'https://qa.test/' };
  const normal = openBrowser(target, closing);
  assert.ok(existsSync(normal.profile));
  await normal.close();
  assert.ok(!existsSync(normal.profile));

  const refusal = denied();
  const failing = openBrowser(target, { ...closing, remove: refusal.remove });
  try {
    await assert.rejects(failing.close(), (error) => /was NOT removed/.test(error.message) && !/secret|[\\/]/.test(error.message));
    assert.ok(existsSync(failing.profile));
  } finally {
    assert.equal(refusal.clean(), 1);
  }
});

test('keeps the profile of a parallel session', async () => {
  const shared = ownTemp(); // stands for the temporary directory that the sessions share
  const parallel = join(shared.own, 'trevvos-commerce-qa-parallel');
  const file = join(parallel, 'session');
  try {
    const test = ownTemp();
    const refusal = denied();
    const { cert } = certificate('qa.test');
    const browser = openBrowser({ host: 'qa.test', cert, url: 'https://qa.test/' }, { ...closing, remove: refusal.remove });
    // The other session starts after this one, so time cannot tell them apart.
    mkdirSync(parallel);
    writeFileSync(file, 'parallel');
    await assert.rejects(browser.close(), /was NOT removed/);
    assert.equal(refusal.clean(), 1);
    test.dispose();
    assert.ok(!existsSync(browser.profile) && !existsSync(test.own));
    assert.equal(tmpdir(), shared.own);
    assert.equal(readFileSync(file, 'utf8'), 'parallel');

    const leftover = ownTemp();
    const unexpected = join(leftover.own, 'trevvos-commerce-qa-unexpected');
    mkdirSync(unexpected);
    assert.throws(leftover.dispose, 'something left is reported');
    assert.ok(existsSync(unexpected), 'and it is not deleted');
    rmdirSync(unexpected);
    rmdirSync(leftover.own);
  } finally {
    rmSync(file, { force: true });
    if (existsSync(parallel)) rmdirSync(parallel);
    shared.dispose();
  }
});

test('ends the probe with an error when the profile remains', { skip: process.platform !== 'win32' }, async (context) => {
  context.after(ownTemp().dispose); // fails if any run leaves a profile
  const log = context.mock.method(console, 'log', () => {});
  const error = context.mock.method(console, 'error', () => {});
  const text = (spy) => spy.mock.calls.map((call) => call.arguments.join(' ')).join('\n');

  assert.equal(await execute(['probe'], { resolveHost: missing, browser: closing }), 0);
  assert.match(text(log), /profile was removed/);
  assert.equal(text(error), '');

  log.mock.resetCalls();
  const refusal = denied();
  try {
    assert.equal(await execute(['probe'], { resolveHost: missing, browser: { ...closing, remove: refusal.remove } }), 1);
    assert.match(text(error), /was NOT removed/);
    assert.doesNotMatch(text(error), /secret|EPERM/);
    assert.doesNotMatch(text(log), /was removed/);
    assert.equal(await listening(), false, 'the callback stops anyway');
  } finally {
    assert.equal(refusal.clean(), 1);
  }

  log.mock.resetCalls();
  error.mock.resetCalls();
  assert.equal(await execute(['probe'], { resolveHost: missing, browser: { executable: join(tmpdir(), 'missing.exe') } }), 1);
  assert.match(text(error), /browser did not open/);
  assert.doesNotMatch(text(log), /was removed/);
  assert.equal(await listening(), false);
});

test('serves the connected web, not the demo, without anything from the backend', async (context) => {
  const google = 'qa-1.apps.googleusercontent.com';
  const backend = applicationEnvironment({ url: 'postgres://qa-database', google, ml: '123', secret: 'qa-client-secret', redirect: 'https://qa.test' });
  assert.equal(backend.NODE_ENV, 'production');
  // The launcher replaces its own environment with the one of the backend before it starts the web.
  const previous = { ...process.env };
  context.after(() => {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, previous);
  });
  Object.assign(process.env, backend);
  const environment = webEnvironment({ google, secret: 'qa-client-secret' });
  for (const name of ['ML_CLIENT_SECRET', 'ML_KEY_HEX', 'JWT_ACCESS_SECRET', 'DATABASE_URL']) assert.ok(!(name in environment), name);

  const web = await startWeb(environment);
  try {
    const page = await (await fetch('http://127.0.0.1:5174/src/main.tsx')).text();
    assert.match(page, /"DEV":\s*true/);
    assert.match(page, /"MODE":\s*"connected"/);
    assert.ok(page.includes(google));
    for (const value of ['qa-client-secret', 'qa-database', backend.ML_KEY_HEX, backend.JWT_ACCESS_SECRET]) assert.ok(!page.includes(value));
  } finally {
    await web.close();
  }
  assert.equal(web.child.exitCode, 0);
  assert.equal(await listening(5174), false);
});

test('refuses to open the demo and stops the web when the launcher is gone', async (context) => {
  context.mock.method(console, 'error', () => {});
  const environment = webEnvironment({ google: 'qa' });
  await assert.rejects(startWeb({ ...environment, NODE_ENV: 'production' }), /did not start in connected mode/);
  assert.equal(await listening(5174), false);

  const web = await startWeb(environment);
  const exited = new Promise((done) => web.child.once('exit', done));
  web.child.disconnect(); // what the web sees when the launcher is killed
  await exited;
  assert.equal(await listening(5174), false);
  await web.close();
});

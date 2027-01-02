import assert from 'node:assert/strict';
import { test } from 'node:test';
import { X509Certificate } from 'node:crypto';
import {
  CALLBACK, applicationEnvironment, assertLoopbackHost, callbackHandler, certificate, logLine, parseOptions,
} from './qa.mjs';

const ids = ['--google-client-id', 'qa-1.apps.googleusercontent.com', '--ml-client-id', '123'];

test('builds the redirect that the backend accepts', () => {
  const { redirect } = parseOptions(['check', 'tc-008']);
  assert.equal(redirect, 'https://localhost' + CALLBACK);
  // Same expression as settings() in mercado-livre.ts: no port, query or upper case.
  assert.match(redirect, /^https:\/\/[a-z0-9.-]+\/commerce\/channels\/mercadolivre\/oauth\/callback$/);
});

test('refuses unknown commands, hosts and identifiers', () => {
  for (const argv of [
    [], ['run', 'tc-008'], ['check'], ['check', 'tc-008', 'extra'], ['check', 'tc-008', '--host', 'a b'],
    ['check', 'tc-008', '--host', 'localhost:8443'], ['check', 'tc-008', '--host', 'x/y'], ['start', 'tc-008'],
    ['start', 'tc-008', ...ids.slice(0, 2)], ['start', 'tc-008', ...ids.slice(0, 3), 'abc'],
  ]) assert.throws(() => parseOptions(argv), undefined, argv.join(' '));
  assert.throws(() => parseOptions(['start', 'tc-008', ...ids, '--ml-client-secret', 'x']));
  assert.equal(parseOptions(['start', 'tc-008', ...ids]).ml, '123');
});

test('accepts only hosts that stay on this computer', async () => {
  const resolving = (...addresses) => async () => addresses.map((address) => ({ address }));
  await assertLoopbackHost('localhost', resolving('::1', '127.0.0.1'));
  for (const addresses of [[], ['10.0.0.5'], ['127.0.0.1', '203.0.113.9']]) {
    await assert.rejects(assertLoopbackHost('qa.example', resolving(...addresses)), /only to this computer/);
  }
  await assert.rejects(assertLoopbackHost('qa.example', async () => { throw new Error('ENOTFOUND'); }));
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
  const { cert } = certificate('localhost');
  const parsed = new X509Certificate(cert);
  assert.equal(parsed.checkHost('localhost'), 'localhost');
  assert.ok(Date.parse(parsed.validTo) - Date.now() < 3 * 864e5);
});

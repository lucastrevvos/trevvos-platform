import test from 'node:test';
import assert from 'node:assert/strict';
import { login } from '../src/http.ts';

const pair = { accessToken: 'first', refreshToken: 'rotate' };
test('parallel 401 responses share a single refresh and preserve the movement', async t => {
  let count = 0;
  const input = { direction: 'in', quantity: 4, eventId: 'event' };
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path.endsWith('/google')) return Response.json(pair);
    if (path.endsWith('/refresh')) {
      count++;
      assert.deepEqual(JSON.parse(options.body), { refreshToken: 'rotate' });
      await new Promise(resolve => setTimeout(resolve, 10));
      return Response.json({ accessToken: 'second', refreshToken: 'new' });
    }
    if (options.method === 'POST') assert.deepEqual(JSON.parse(options.body), input);
    if (options.headers.Authorization === 'Bearer first') return new Response(null, { status: 401 });
    assert.equal(options.headers.Authorization, 'Bearer second');
    return Response.json([]);
  });
  const { api } = await login('fixture', assert.fail);
  await Promise.all([api.organizations(), api.move('org', 'sku', input)]);
  assert.equal(count, 1);
});

test('failed refresh ends session once and blocks later requests', async t => {
  let expired = 0;
  const mock = t.mock.method(globalThis, 'fetch', async path =>
    path.endsWith('/google') ? Response.json(pair) : new Response(null, { status: 401 }));
  const { api } = await login('fixture', () => expired++);
  await assert.rejects(api.organizations(), /expirada/);
  await assert.rejects(api.organizations(), /encerrada/);
  assert.equal(expired, 1);
  assert.equal(mock.mock.callCount(), 3);
});

test('business errors do not rotate credentials or repeat writes', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async path =>
    path.endsWith('/google') ? Response.json(pair) : Response.json({message:'Insufficient stock'}, {status:409}));
  const { api } = await login('fixture', assert.fail);
  await assert.rejects(api.move('org','id',{ direction:'out', quantity:2, eventId:'a' }), /insuficiente/);
  assert.equal(mock.mock.callCount(), 2);
});

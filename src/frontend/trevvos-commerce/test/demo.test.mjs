import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoApi } from '../src/demo.ts';
import { parsePrice } from '../src/format.ts';

test('creates an independent company and a product with canonical SKU', async () => {
  const api = createDemoApi();
  const org = await api.createOrganization('  Loja B  ');
  assert.equal(org.name, 'Loja B');
  assert.deepEqual(await api.products(org.id), []);
  const product = await api.createProduct(org.id, 'Produto', { sku: ' cam-pt-m ', name: 'M', priceCents: 1000 });
  assert.equal(product.variants[0].sku, 'CAM-PT-M');
  assert.equal((await api.balance(org.id, product.variants[0].id)).quantity, 0);
  await assert.rejects(api.product('demo-store', product.id));
  assert.equal((await api.products('demo-store')).length, 2);
});

test('rejects duplicate SKU and preserves product state', async () => {
  const api = createDemoApi();
  await assert.rejects(api.createProduct('demo-store', 'Duplicate', { sku: 'cam-pt-m', name: 'M', priceCents: 10 }));
  assert.equal((await api.products('demo-store')).length, 2);
});

test('adds variant and updates price using integer cents', async () => {
  const api = createDemoApi();
  const v = await api.addVariant('demo-store', 'demo-shirt', { sku: 'CAM-PT-P', name: 'P', priceCents: 3000 });
  const updated = await api.updatePrice('demo-store', 'demo-shirt', v.id, 4290);
  assert.equal(updated.priceCents, 4290);
  assert.equal((await api.product('demo-store', 'demo-shirt')).variants.length, 3);
});

test('stock rejects oversell and replays event only once', async () => {
  const api = createDemoApi();
  const org = 'demo-store', id = 'demo-shirt-m';
  const event = { eventId: crypto.randomUUID(), direction: 'out', quantity: 3 };
  const first = await api.move(org, id, event);
  assert.deepEqual(await api.move(org, id, event), first);
  await assert.rejects(api.move(org, id, { ...event, quantity: 4 }));
  await assert.rejects(api.move(org, id, { eventId: crypto.randomUUID(), direction: 'out', quantity: 100 }));
  assert.equal((await api.balance(org, id)).quantity, 21);
  assert.equal((await api.movements(org, id)).length, 2);
});

test('parses Brazilian decimal prices without floating-point rounding', () => {
  assert.equal(parsePrice('49,90'), 4990);
  assert.equal(parsePrice('0.01'), 1);
  assert.equal(parsePrice('100'), 10000);
  for (const value of ['-1', '1.234', '', '1e3', '21474836.48']) assert.throws(() => parsePrice(value));
});

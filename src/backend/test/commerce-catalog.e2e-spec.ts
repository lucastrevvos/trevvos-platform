import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('Commerce catalog (e2e)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let tokens: AccessTokenService;
  const userIds: string[] = [];
  const organizationIds: string[] = [];

  async function user() {
    const id = randomUUID();
    userIds.push(id);
    await database.query('INSERT INTO identity.users (id) VALUES ($1)', [id]);
    return `Bearer ${await tokens.issue(id, randomUUID())}`;
  }

  async function organization(auth: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/commerce/organizations').set('Authorization', auth)
      .send({ name: 'Catalog test' }).expect(201);
    const id = response.body.id as string;
    organizationIds.push(id);
    return id;
  }

  function route(id: string): string {
    return `/commerce/organizations/${id}/products`;
  }

  function payload(sku = 'CAM-PT-M') {
    return { name: 'Camiseta', variant: { sku, name: 'Preta M', priceCents: 4990 } };
  }

  function create(id: string, auth: string, sku?: string, status = 201) {
    return request(app.getHttpServer()).post(route(id))
      .set('Authorization', auth).send(payload(sku)).expect(status);
  }

  async function join(id: string, owner: string, recipient: string, role: 'admin' | 'member') {
    const invitation = await request(app.getHttpServer())
      .post(`/commerce/organizations/${id}/invitations`)
      .set('Authorization', owner).send({ role }).expect(201);
    await request(app.getHttpServer()).post('/commerce/invitations/accept')
      .set('Authorization', recipient).send({ token: invitation.body.token }).expect(201);
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    await app.init();
    database = app.get(DatabaseService);
    tokens = app.get(AccessTokenService);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      if (database) {
        await database.transaction(async (client) => {
          for (const table of ['product_variants', 'products', 'organization_invitations', 'organization_members']) {
            await client.query(
              `DELETE FROM commerce.${table} WHERE organization_id = ANY($1::uuid[])`,
              [organizationIds],
            );
          }
          await client.query('DELETE FROM commerce.organizations WHERE id = ANY($1::uuid[])', [organizationIds]);
          await client.query('DELETE FROM identity.users WHERE id = ANY($1::uuid[])', [userIds]);
        });
      }
    } finally {
      await app.close();
    }
  });

  it('creates a product and normalized sellable variant, adds a variant and updates price', async () => {
    const auth = await user();
    const id = await organization(auth);
    const response = await create(id, auth, '  cam-pt-m  ');
    const product = response.body;
    expect(product).toMatchObject({
      id: expect.any(String), name: 'Camiseta',
      variants: [{ id: expect.any(String), productId: expect.any(String), sku: 'CAM-PT-M', name: 'Preta M', priceCents: 4990, currency: 'BRL', createdAt: expect.any(String) }],
    });
    expect(product.variants[0].productId).toBe(product.id);
    const extra = await request(app.getHttpServer())
      .post(`${route(id)}/${product.id}/variants`).set('Authorization', auth)
      .send({ sku: 'CAM-PT-P', name: 'Preta P', priceCents: 3990 }).expect(201);
    const updated = await request(app.getHttpServer())
      .patch(`${route(id)}/${product.id}/variants/${extra.body.id}/price`)
      .set('Authorization', auth).send({ priceCents: 4590 }).expect(200);
    expect(updated.body.priceCents).toBe(4590);
    const detail = await request(app.getHttpServer()).get(`${route(id)}/${product.id}`)
      .set('Authorization', auth).expect(200).expect('Cache-Control', 'no-store');
    expect(detail.body.variants).toEqual(expect.arrayContaining([
      product.variants[0], updated.body,
    ]));
    expect(detail.body.variants).toHaveLength(2);
    const list = await request(app.getHttpServer()).get(route(id))
      .set('Authorization', auth).expect(200);
    expect(list.body).toEqual([{ id: product.id, name: product.name, createdAt: product.createdAt }]);
  });

  it('rejects duplicate SKUs across products and rolls back the failed product', async () => {
    const auth = await user();
    const id = await organization(auth);
    const product = await create(id, auth, 'SAME');
    await create(id, auth, 'same', 409);
    await request(app.getHttpServer()).post(`${route(id)}/${product.body.id}/variants`)
      .set('Authorization', auth).send({ sku: ' SAME ', name: 'Duplicate', priceCents: 0 }).expect(409);
    const result = await database.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM commerce.products WHERE organization_id = $1', [id],
    );
    expect(result.rows[0]?.total).toBe(1);
  });

  it('allows the same SKU in independent tenants and prevents cross-tenant reads and writes', async () => {
    const first = await user();
    const second = await user();
    const a = await organization(first);
    const b = await organization(second);
    const one = await create(a, first, 'SHARED');
    const two = await create(b, second, 'SHARED');
    expect(one.body.id).not.toBe(two.body.id);
    await request(app.getHttpServer()).get(route(a)).set('Authorization', second).expect(404);
    await request(app.getHttpServer()).get(`${route(b)}/${one.body.id}`)
      .set('Authorization', second).expect(404);
    await request(app.getHttpServer()).post(`${route(b)}/${one.body.id}/variants`)
      .set('Authorization', second).send({ sku: 'NEW', name: 'New', priceCents: 0 }).expect(404);
    await request(app.getHttpServer())
      .patch(`${route(b)}/${two.body.id}/variants/${one.body.variants[0].id}/price`)
      .set('Authorization', second).send({ priceCents: 0 }).expect(404);
    const list = await request(app.getHttpServer()).get(route(b)).set('Authorization', second).expect(200);
    expect(list.body.map((item: { id: string }) => item.id)).toEqual([two.body.id]);
  });

  it('enforces member read-only access and permits admin writes', async () => {
    const owner = await user();
    const admin = await user();
    const member = await user();
    const id = await organization(owner);
    await join(id, owner, admin, 'admin');
    await join(id, owner, member, 'member');
    const product = await create(id, admin);
    await request(app.getHttpServer()).get(route(id)).set('Authorization', member).expect(200);
    await request(app.getHttpServer()).get(`${route(id)}/${product.body.id}`)
      .set('Authorization', member).expect(200);
    await create(id, member, 'DENIED', 403);
    await request(app.getHttpServer()).post(`${route(id)}/${product.body.id}/variants`)
      .set('Authorization', member).send({ sku: 'DENIED', name: 'Denied', priceCents: 0 }).expect(403);
    await request(app.getHttpServer())
      .patch(`${route(id)}/${product.body.id}/variants/${product.body.variants[0].id}/price`)
      .set('Authorization', member).send({ priceCents: 1 }).expect(403);
  });

  it('requires authentication and rejects malformed or injected catalog fields', async () => {
    const auth = await user();
    const id = await organization(auth);
    await request(app.getHttpServer()).get(route(id)).expect(401);
    await request(app.getHttpServer()).post(route(id)).send(payload()).expect(401);
    await request(app.getHttpServer()).get(route('bad')).set('Authorization', auth).expect(400);
    for (const body of [
      { name: 'Camiseta' },
      { ...payload(), organizationId: randomUUID() },
      { ...payload(), variant: [payload().variant] },
      { ...payload(), variant: { ...payload().variant, currency: 'USD' } },
      { ...payload(), variant: { ...payload().variant, priceCents: 1.5 } },
      { ...payload(), variant: { ...payload().variant, priceCents: '100' } },
      { ...payload(), variant: { ...payload().variant, sku: 'A B' } },
    ]) {
      await request(app.getHttpServer()).post(route(id)).set('Authorization', auth)
        .send(body).expect(400);
    }
    await request(app.getHttpServer()).get(route(id)).set('Authorization', auth).expect(200).expect([]);
  });

  it('serializes concurrent duplicate SKU creation without orphan products', async () => {
    const auth = await user();
    const id = await organization(auth);
    const results = await Promise.all(['RACE', 'race'].map((sku) =>
      request(app.getHttpServer()).post(route(id)).set('Authorization', auth).send(payload(sku)),
    ));
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const count = await database.query<{ products: number; variants: number }>(
      `SELECT
       (SELECT count(*)::int FROM commerce.products WHERE organization_id = $1) AS products,
       (SELECT count(*)::int FROM commerce.product_variants WHERE organization_id = $1) AS variants`,
      [id],
    );
    expect(count.rows[0]).toEqual({ products: 1, variants: 1 });
  });
});

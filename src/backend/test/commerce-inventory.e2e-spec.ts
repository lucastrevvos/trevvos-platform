import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('Commerce inventory (e2e)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let tokens: AccessTokenService;
  const userIds: string[] = [];
  const organizationIds: string[] = [];

  async function user() {
    const id = randomUUID();
    userIds.push(id);
    await database.query('INSERT INTO identity.users (id) VALUES ($1)', [id]);
    return { id, auth: `Bearer ${await tokens.issue(id, randomUUID())}` };
  }

  async function fixture(auth: string) {
    const org = await request(app.getHttpServer()).post('/commerce/organizations')
      .set('Authorization', auth).send({ name: 'Inventory test' }).expect(201);
    const organizationId = org.body.id as string;
    organizationIds.push(organizationId);
    const product = await request(app.getHttpServer())
      .post(`/commerce/organizations/${organizationId}/products`)
      .set('Authorization', auth)
      .send({ name: 'Product', variant: { sku: 'INV-01', name: 'Default', priceCents: 1000 } })
      .expect(201);
    const variantId = product.body.variants[0].id as string;
    return { organizationId, variantId, route: `/commerce/organizations/${organizationId}/inventory/${variantId}` };
  }

  function move(route: string, auth: string, direction: 'in' | 'out', quantity: number, eventId = randomUUID()) {
    return request(app.getHttpServer()).post(`${route}/movements`)
      .set('Authorization', auth).send({ eventId, direction, quantity });
  }

  async function join(id: string, owner: string, recipient: string, role: 'member' | 'admin') {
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
          for (const table of [
            'inventory_movements', 'inventory_balances', 'product_variants', 'products',
            'organization_invitations', 'organization_members',
          ]) {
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

  it('starts at zero and records receipts and issues with attributable history', async () => {
    const owner = await user();
    const f = await fixture(owner.auth);
    await request(app.getHttpServer()).get(f.route).set('Authorization', owner.auth)
      .expect(200).expect({ variantId: f.variantId, quantity: 0 });
    const received = await move(f.route, owner.auth, 'in', 20).expect(200);
    const issued = await move(f.route, owner.auth, 'out', 3).expect(200);
    expect(received.body).toMatchObject({ direction: 'in', quantity: 20, balanceAfter: 20, actorUserId: owner.id });
    expect(issued.body).toMatchObject({ direction: 'out', quantity: 3, balanceAfter: 17, actorUserId: owner.id });
    await request(app.getHttpServer()).get(f.route).set('Authorization', owner.auth)
      .expect(200).expect('Cache-Control', 'no-store').expect({ variantId: f.variantId, quantity: 17 });
    const history = await request(app.getHttpServer()).get(`${f.route}/movements`)
      .set('Authorization', owner.auth).expect(200);
    expect(history.body).toEqual([issued.body, received.body]);
  });

  it('rejects insufficient stock and permits retrying a failed event after replenishment', async () => {
    const owner = await user();
    const f = await fixture(owner.auth);
    const eventId = randomUUID();
    await move(f.route, owner.auth, 'out', 2, eventId).expect(409);
    await move(f.route, owner.auth, 'in', 5).expect(200);
    const result = await move(f.route, owner.auth, 'out', 2, eventId).expect(200);
    expect(result.body.balanceAfter).toBe(3);
    const history = await request(app.getHttpServer()).get(`${f.route}/movements`)
      .set('Authorization', owner.auth).expect(200);
    expect(history.body).toHaveLength(2);
  });

  it('makes concurrent identical events idempotent and rejects changed payloads', async () => {
    const owner = await user();
    const f = await fixture(owner.auth);
    const eventId = randomUUID();
    const results = await Promise.all([
      move(f.route, owner.auth, 'in', 10, eventId),
      move(f.route, owner.auth, 'in', 10, eventId),
    ]);
    expect(results.map((result) => result.status)).toEqual([200, 200]);
    expect(results[0].body).toEqual(results[1].body);
    await move(f.route, owner.auth, 'out', 1).expect(200);
    const retry = await move(f.route, owner.auth, 'in', 10, eventId).expect(200);
    expect(retry.body).toEqual(results[0].body);
    await move(f.route, owner.auth, 'in', 11, eventId).expect(409);
    await request(app.getHttpServer()).get(f.route).set('Authorization', owner.auth)
      .expect(200).expect({ variantId: f.variantId, quantity: 9 });
  });

  it('serializes competing withdrawals without overselling', async () => {
    const owner = await user();
    const f = await fixture(owner.auth);
    await move(f.route, owner.auth, 'in', 5).expect(200);
    const results = await Promise.all([
      move(f.route, owner.auth, 'out', 4),
      move(f.route, owner.auth, 'out', 4),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    await request(app.getHttpServer()).get(f.route).set('Authorization', owner.auth)
      .expect(200).expect({ variantId: f.variantId, quantity: 1 });
  });

  it('enforces tenant and role permissions including event actor ownership', async () => {
    const owner = await user();
    const member = await user();
    const admin = await user();
    const outsider = await user();
    const f = await fixture(owner.auth);
    const other = await fixture(outsider.auth);
    await join(f.organizationId, owner.auth, member.auth, 'member');
    await join(f.organizationId, owner.auth, admin.auth, 'admin');
    const eventId = randomUUID();
    await move(f.route, admin.auth, 'in', 7, eventId).expect(200);
    await move(f.route, owner.auth, 'in', 7, eventId).expect(409);
    await request(app.getHttpServer()).get(f.route).set('Authorization', member.auth).expect(200);
    await move(f.route, member.auth, 'out', 1).expect(403);
    await request(app.getHttpServer()).get(f.route).set('Authorization', outsider.auth).expect(404);
    await move(f.route, outsider.auth, 'in', 1).expect(404);
    const foreign = `/commerce/organizations/${other.organizationId}/inventory/${f.variantId}`;
    await request(app.getHttpServer()).get(foreign).set('Authorization', outsider.auth).expect(404);
    await move(foreign, outsider.auth, 'in', 1).expect(404);
  });

  it('rejects malformed inputs and overflow without changing stock', async () => {
    const owner = await user();
    const f = await fixture(owner.auth);
    await request(app.getHttpServer()).get(f.route).expect(401);
    for (const body of [
      { eventId: 'bad', direction: 'in', quantity: 1 },
      { eventId: randomUUID(), direction: 'other', quantity: 1 },
      { eventId: randomUUID(), direction: 'in', quantity: 0 },
      { eventId: randomUUID(), direction: 'in', quantity: 1.5 },
      { eventId: randomUUID(), direction: 'in', quantity: '1' },
      { eventId: randomUUID(), direction: 'in', quantity: 1, actorUserId: randomUUID() },
    ]) {
      await request(app.getHttpServer()).post(`${f.route}/movements`)
        .set('Authorization', owner.auth).send(body).expect(400);
    }
    await move(f.route, owner.auth, 'in', 2147483647).expect(200);
    await move(f.route, owner.auth, 'in', 1).expect(409);
    await request(app.getHttpServer()).get(f.route).set('Authorization', owner.auth)
      .expect(200).expect({ variantId: f.variantId, quantity: 2147483647 });
  });
});

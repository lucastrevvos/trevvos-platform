import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('Commerce organizations (e2e)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let tokens: AccessTokenService;
  const userIds: string[] = [];

  async function createUser(): Promise<string> {
    const id = randomUUID();
    userIds.push(id);
    await database.query('INSERT INTO identity.users (id) VALUES ($1)', [id]);
    return `Bearer ${await tokens.issue(id, randomUUID())}`;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
          const removed = await client.query<{ organization_id: string }>(
            `DELETE FROM commerce.organization_members
             WHERE user_id = ANY($1::uuid[])
             RETURNING organization_id`,
            [userIds],
          );
          await client.query(
            'DELETE FROM commerce.organizations WHERE id = ANY($1::uuid[])',
            [removed.rows.map((row) => row.organization_id)],
          );
          await client.query(
            'DELETE FROM identity.users WHERE id = ANY($1::uuid[])',
            [userIds],
          );
        });
      }
    } finally {
      await app.close();
    }
  });

  it('requires authentication on both routes', async () => {
    await request(app.getHttpServer())
      .get('/commerce/organizations')
      .expect(401);
    await request(app.getHttpServer())
      .post('/commerce/organizations')
      .send({ name: 'Example' })
      .expect(401);
  });

  it('creates an organization and owner membership without driver registration', async () => {
    const authorization = await createUser();
    const result = await request(app.getHttpServer())
      .post('/commerce/organizations')
      .set('Authorization', authorization)
      .send({ name: '  Example Store  ' })
      .expect(201)
      .expect('Cache-Control', 'no-store');

    expect(result.body).toMatchObject({
      id: expect.any(String),
      name: 'Example Store',
      role: 'owner',
      createdAt: expect.any(String),
    });

    const list = await request(app.getHttpServer())
      .get('/commerce/organizations')
      .set('Authorization', authorization)
      .expect(200)
      .expect('Cache-Control', 'no-store');

    expect(list.body).toEqual([result.body]);
  });

  it('isolates organizations by authenticated membership', async () => {
    const first = await createUser();
    const second = await createUser();
    const created = await request(app.getHttpServer())
      .post('/commerce/organizations')
      .set('Authorization', first)
      .send({ name: 'Same Name' })
      .expect(201);

    await request(app.getHttpServer())
      .get('/commerce/organizations')
      .set('Authorization', second)
      .expect(200)
      .expect([]);

    const other = await request(app.getHttpServer())
      .post('/commerce/organizations')
      .set('Authorization', second)
      .send({ name: 'Same Name' })
      .expect(201);

    expect(other.body.id).not.toBe(created.body.id);
    await request(app.getHttpServer())
      .get('/commerce/organizations')
      .set('Authorization', first)
      .expect(200)
      .expect([created.body]);
    await request(app.getHttpServer())
      .get('/commerce/organizations')
      .set('Authorization', second)
      .expect(200)
      .expect([other.body]);
  });

  it('rejects invalid names and client-supplied ownership fields', async () => {
    const authorization = await createUser();
    for (const body of [
      { name: '   ' },
      { name: 123 },
      { name: 'x'.repeat(121) },
      { name: 'Store', userId: randomUUID() },
      { name: 'Store', role: 'owner' },
      { name: 'Store', organizationId: randomUUID() },
    ]) {
      await request(app.getHttpServer())
        .post('/commerce/organizations')
        .set('Authorization', authorization)
        .send(body)
        .expect(400);
    }
    await request(app.getHttpServer())
      .get('/commerce/organizations')
      .set('Authorization', authorization)
      .expect(200)
      .expect([]);
  });
});

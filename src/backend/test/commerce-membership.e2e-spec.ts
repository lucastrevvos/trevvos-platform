import { createHash, randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('Commerce membership (e2e)', () => {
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

  async function organization(auth: string): Promise<string> {
    const result = await request(app.getHttpServer())
      .post('/commerce/organizations')
      .set('Authorization', auth)
      .send({ name: 'Membership test' })
      .expect(201);
    const id = result.body.id as string;
    organizationIds.push(id);
    return id;
  }

  function route(id: string): string {
    return `/commerce/organizations/${id}`;
  }

  async function invite(id: string, auth: string, role: 'admin' | 'member'): Promise<string> {
    const result = await request(app.getHttpServer())
      .post(`${route(id)}/invitations`)
      .set('Authorization', auth)
      .send({ role })
      .expect(201)
      .expect('Cache-Control', 'no-store');
    expect(result.body.token).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.parse(result.body.expiresAt)).toBeGreaterThan(Date.now());
    return result.body.token as string;
  }

  async function accept(auth: string, token: string, status = 201) {
    return request(app.getHttpServer())
      .post('/commerce/invitations/accept')
      .set('Authorization', auth)
      .send({ token })
      .expect(status);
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
          await client.query(
            'DELETE FROM commerce.organization_invitations WHERE organization_id = ANY($1::uuid[])',
            [organizationIds],
          );
          await client.query(
            'DELETE FROM commerce.organization_members WHERE organization_id = ANY($1::uuid[])',
            [organizationIds],
          );
          await client.query(
            'DELETE FROM commerce.organizations WHERE id = ANY($1::uuid[])',
            [organizationIds],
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

  it('enforces authentication, UUID validation and tenant scope', async () => {
    const owner = await user();
    const outsider = await user();
    const id = await organization(owner.auth);
    await request(app.getHttpServer()).get(route(id)).expect(401);
    await request(app.getHttpServer())
      .get(route('invalid')).set('Authorization', owner.auth).expect(400);
    await request(app.getHttpServer())
      .get(route(id)).set('Authorization', outsider.auth).expect(404);
    await request(app.getHttpServer())
      .get(`${route(id)}/members`).set('Authorization', outsider.auth).expect(404);
    await request(app.getHttpServer())
      .post(`${route(id)}/invitations`).set('Authorization', outsider.auth)
      .send({ role: 'member' }).expect(404);
    await request(app.getHttpServer())
      .delete(`${route(id)}/members/${owner.id}`)
      .set('Authorization', outsider.auth).expect(404);
  });

  it('accepts an invitation explicitly and stores only its hash', async () => {
    const owner = await user();
    const member = await user();
    const id = await organization(owner.auth);
    const token = await invite(id, owner.auth, 'member');
    const stored = await database.query<{ token_hash: string; consumed_at: Date | null }>(
      'SELECT token_hash, consumed_at FROM commerce.organization_invitations WHERE organization_id = $1',
      [id],
    );
    expect(stored.rows).toEqual([{
      token_hash: createHash('sha256').update(token).digest('hex'),
      consumed_at: null,
    }]);
    await request(app.getHttpServer())
      .get(route(id)).set('Authorization', member.auth).expect(404);
    await request(app.getHttpServer())
      .post('/commerce/invitations/accept').send({ token }).expect(401);
    const result = await accept(member.auth, token);
    expect(result.body).toMatchObject({ id, role: 'member' });
    await accept(member.auth, token, 404);
    const list = await request(app.getHttpServer())
      .get('/commerce/organizations').set('Authorization', member.auth).expect(200);
    expect(list.body).toEqual([result.body]);
  });

  it('separates owner, admin and member permissions', async () => {
    const owner = await user();
    const admin = await user();
    const member = await user();
    const id = await organization(owner.auth);
    await accept(admin.auth, await invite(id, owner.auth, 'admin'));
    await accept(member.auth, await invite(id, owner.auth, 'member'));
    await request(app.getHttpServer())
      .get(route(id)).set('Authorization', member.auth).expect(200);
    const list = await request(app.getHttpServer())
      .get(`${route(id)}/members`).set('Authorization', admin.auth).expect(200);
    expect(list.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: owner.id, role: 'owner' }),
      expect.objectContaining({ userId: admin.id, role: 'admin' }),
      expect.objectContaining({ userId: member.id, role: 'member' }),
    ]));
    expect(list.body).toHaveLength(3);
    await request(app.getHttpServer())
      .get(`${route(id)}/members`).set('Authorization', member.auth).expect(403);
    for (const auth of [admin.auth, member.auth]) {
      await request(app.getHttpServer())
        .post(`${route(id)}/invitations`).set('Authorization', auth)
        .send({ role: 'admin' }).expect(403);
      await request(app.getHttpServer())
        .delete(`${route(id)}/members/${owner.id}`).set('Authorization', auth).expect(403);
    }
    await request(app.getHttpServer())
      .delete(`${route(id)}/members/${member.id}`).set('Authorization', admin.auth).expect(403);
  });

  it('rejects privilege escalation and protects the owner', async () => {
    const owner = await user();
    const id = await organization(owner.auth);
    for (const body of [
      { role: 'owner' },
      { role: 'member', userId: randomUUID() },
      { role: 'admin', organizationId: randomUUID() },
      { role: 'other' },
    ]) {
      await request(app.getHttpServer())
        .post(`${route(id)}/invitations`).set('Authorization', owner.auth)
        .send(body).expect(400);
    }
    await request(app.getHttpServer())
      .delete(`${route(id)}/members/${owner.id}`).set('Authorization', owner.auth).expect(404);
    const detail = await request(app.getHttpServer())
      .get(route(id)).set('Authorization', owner.auth).expect(200);
    expect(detail.body.role).toBe('owner');
  });

  it('revokes membership without touching other organizations', async () => {
    const owner = await user();
    const member = await user();
    const id = await organization(owner.auth);
    const other = await organization(member.auth);
    await accept(member.auth, await invite(id, owner.auth, 'member'));
    await request(app.getHttpServer())
      .delete(`${route(id)}/members/${member.id}`).set('Authorization', owner.auth).expect(204);
    await request(app.getHttpServer())
      .get(route(id)).set('Authorization', member.auth).expect(404);
    await request(app.getHttpServer())
      .get(route(other)).set('Authorization', member.auth).expect(200);
    await request(app.getHttpServer())
      .delete(`${route(other)}/members/${member.id}`).set('Authorization', owner.auth).expect(404);
  });

  it('rejects expired and invalid invitations without granting access', async () => {
    const owner = await user();
    const member = await user();
    const id = await organization(owner.auth);
    const token = await invite(id, owner.auth, 'member');
    await database.query(
      `UPDATE commerce.organization_invitations
       SET created_at = NOW() - INTERVAL '2 days',
           expires_at = NOW() - INTERVAL '1 day'
       WHERE organization_id = $1`,
      [id],
    );
    await accept(member.auth, token, 404);
    await accept(member.auth, 'invalid', 400);
    await accept(member.auth, '0'.repeat(64), 404);
    await request(app.getHttpServer())
      .get(route(id)).set('Authorization', member.auth).expect(404);
  });

  it('keeps invitations available after duplicate membership attempts', async () => {
    const owner = await user();
    const member = await user();
    const id = await organization(owner.auth);
    const token = await invite(id, owner.auth, 'admin');
    await accept(owner.auth, token, 409);
    const result = await accept(member.auth, token);
    expect(result.body).toMatchObject({ id, role: 'admin' });
  });

  it('allows exactly one concurrent invitation acceptance', async () => {
    const owner = await user();
    const first = await user();
    const second = await user();
    const id = await organization(owner.auth);
    const token = await invite(id, owner.auth, 'member');
    const results = await Promise.all([first, second].map(({ auth }) =>
      request(app.getHttpServer()).post('/commerce/invitations/accept')
        .set('Authorization', auth).send({ token }),
    ));
    expect(results.map((result) => result.status).sort()).toEqual([201, 404]);
    const members = await database.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM commerce.organization_members WHERE organization_id = $1',
      [id],
    );
    expect(members.rows[0]?.total).toBe(2);
  });
});

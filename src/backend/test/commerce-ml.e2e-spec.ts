import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, vi, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('Commerce Mercado Livre (e2e)', () => {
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
      .set('Authorization', auth).send({ name: 'OAuth QA' }).expect(201);
    const id = org.body.id as string;
    organizationIds.push(id);
    return { id, path: '/commerce/organizations/' + id + '/channels/mercadolivre' };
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


  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    try {
      await database.transaction(async client => {
        for (const table of ['ml_connections', 'ml_oauth_attempts', 'organization_invitations', 'organization_members']) {
          await client.query('DELETE FROM commerce.' + table + ' WHERE organization_id=ANY($1::uuid[])', [organizationIds]);
        }
        await client.query('DELETE FROM commerce.organizations WHERE id=ANY($1::uuid[])', [organizationIds]);
        await client.query('DELETE FROM identity.users WHERE id=ANY($1::uuid[])', [userIds]);
      });
    } finally { await app.close(); }
  });

  const callback = '/commerce/channels/mercadolivre/oauth/callback';
  function enable() {
    vi.stubEnv('ML_ENABLED', 'true');
    vi.stubEnv('ML_CLIENT_ID', '123');
    vi.stubEnv('ML_CLIENT_SECRET', 'fixture');
    vi.stubEnv('ML_REDIRECT_URI', 'https://example.org' + callback);
    vi.stubEnv('ML_KEY_HEX', 'b'.repeat(64));
  }

  it('fails closed, requires authentication and permits only the owner', async () => {
    const owner = await user();
    const other = await user();
    const org = await fixture(owner.auth);
    const start = () => request(app.getHttpServer()).post(org.path + '/authorize');
    vi.stubEnv('ML_ENABLED', 'false');
    await start().expect(401);
    await start().set('Authorization', owner.auth).expect(503);
    enable();
    await start().set('Authorization', other.auth).expect(404);
    await join(org.id, owner.auth, other.auth, 'admin');
    await start().set('Authorization', other.auth).expect(403);
    const status = () => request(app.getHttpServer()).get(org.path + '/status');
    await status().expect(401);
    await status().set('Authorization', other.auth).expect(403);
  });

  it('binds a one-time receipt to session and organization and seals credentials', async () => {
    enable();
    const owner = await user();
    const org = await fixture(owner.auth);
    const second = await fixture(owner.auth);
    const http = request(app.getHttpServer());
    const start = await http.post(org.path + '/authorize').set('Authorization', owner.auth).expect(201);
    const url = new URL(start.body.authorizationUrl);
    const state = url.searchParams.get('state');
    const receive = () => http.get(callback).query({ state, code: 'fake-code' });
    await http.get(callback).query({ state: 'a'.repeat(43), code: 'fake-code' }).expect(400);
    const result = await receive().expect(200);
    await receive().expect(400);
    const finish = (path: string, auth: string) => http.post(path + '/complete')
      .set('Authorization', auth).send({ receipt: result.body.receipt });
    await finish(second.path, owner.auth).expect(400);
    await finish(org.path, 'Bearer ' + await tokens.issue(owner.id, randomUUID())).expect(400);
    const provider = vi.fn(async () => Response.json({
      user_id: 12345678, access_token: 'secret-access', refresh_token: 'secret-refresh', expires_in: 21600,
    }));
    vi.stubGlobal('fetch', provider);
    const responses = await Promise.all([finish(org.path, owner.auth), finish(org.path, owner.auth)]);
    expect(responses.map(x => x.status).sort()).toEqual([200, 400]);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(responses.find(x => x.status === 200)?.body).toEqual({ connected: true, sellerId: '12345678' });
    await http.get(org.path + '/status').set('Authorization', owner.auth)
      .expect(200, { connected: true, sellerId: '12345678' });
    await http.get(second.path + '/status').set('Authorization', owner.auth)
      .expect(200, { connected: false });
    const rows = await database.query<{ credentials_box: Buffer }>(
      'SELECT credentials_box FROM commerce.ml_connections WHERE organization_id=$1', [org.id]);
    expect(rows.rows[0].credentials_box.includes('secret-')).toBe(false);
    await http.post(org.path + '/authorize').set('Authorization', owner.auth).expect(409);
  });
});

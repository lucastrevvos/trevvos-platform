import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AccountDeletionService } from '../src/account-deletion/account-deletion.service.js';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { DriverAccountData } from '../src/drivers/driver-account-data.js';
import { DriversService } from '../src/drivers/drivers.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';
import { AuthChallengeService } from '../src/identity/auth/auth-challenge.service.js';
import { GoogleAuthService } from '../src/identity/auth/google-auth.service.js';

const issuer = 'https://accounts.google.com';
const path = '/identity/account/delete';
const confirmation = 'DELETE_TREVVOS_ACCOUNT';

describe('Trevvos account deletion (isolated test database)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  const users: string[] = [];
  const organizations: string[] = [];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleAuthService)
      .useValue({
        // The fixture token carries its own claims; signature checks belong to Google Login tests.
        verifyIdToken: async (token: string) => {
          const [subject, nonce] = token.split('|');
          return { issuer, subject, nonce, email: subject + '@example.com', displayName: 'Person' };
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
    db = app.get(DatabaseService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (!app) return;
    try {
      await db.transaction(async (tx) => {
        const all = (sql: string, ids = users) => tx.query(sql, [ids]);
        await all('DELETE FROM commerce.inventory_movements WHERE organization_id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM commerce.inventory_balances WHERE organization_id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM commerce.product_variants WHERE organization_id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM commerce.products WHERE organization_id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM commerce.ml_connections WHERE organization_id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM commerce.organization_members WHERE organization_id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM commerce.organizations WHERE id=ANY($1::uuid[])', organizations);
        await all('DELETE FROM public.collective_offers WHERE driver_id IN (SELECT id FROM public.drivers WHERE user_id=ANY($1::uuid[]))');
        await all('DELETE FROM public.drivers WHERE user_id=ANY($1::uuid[])');
        await all('DELETE FROM trevvos_todo.lists WHERE owner_guest_id IN (SELECT guest_id FROM trevvos_todo.account_links WHERE user_id=ANY($1::uuid[]))');
        const guests = await tx.query<{ guest_id: string }>(
          'DELETE FROM trevvos_todo.account_links WHERE user_id=ANY($1::uuid[]) RETURNING guest_id',
          [users],
        );
        await all('DELETE FROM trevvos_todo.guests WHERE id=ANY($1::uuid[])', guests.rows.map((r) => r.guest_id));
        await all('DELETE FROM identity.refresh_tokens WHERE session_id IN (SELECT id FROM identity.sessions WHERE user_id=ANY($1::uuid[]))');
        await all('DELETE FROM identity.sessions WHERE user_id=ANY($1::uuid[])');
        await all('DELETE FROM identity.external_identities WHERE user_id=ANY($1::uuid[])');
        await all('DELETE FROM identity.users WHERE id=ANY($1::uuid[])');
      });
    } finally {
      await app.close();
    }
  });

  const google = async (subject: string) =>
    subject + '|' + (await app.get(AuthChallengeService).issue());

  async function person(subject = randomUUID()) {
    const http = request(app.getHttpServer());
    const user = await db.query<{ id: string }>(
      'SELECT user_id AS id FROM identity.external_identities WHERE subject=$1',
      [subject],
    );
    const id =
      user.rows[0]?.id ??
      (
        await db.query<{ id: string }>(
          "INSERT INTO identity.users(email,display_name) VALUES ($1,'Person') RETURNING id",
          [subject + '@example.com'],
        )
      ).rows[0].id;
    if (!user.rows[0])
      await db.query(
        'INSERT INTO identity.external_identities(user_id,issuer,subject) VALUES ($1,$2,$3)',
        [id, issuer, subject],
      );
    users.push(id);
    const sid = randomUUID();
    await db.query(
      "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [sid, id],
    );
    const auth = 'Bearer ' + (await app.get(AccessTokenService).issue(id, sid));
    const call = (method: 'get' | 'post' | 'delete', url: string, body?: object) => {
      const pending = http[method](url).set('Authorization', auth);
      return body ? pending.send(body) : pending;
    };
    return { id, sid, subject, auth, call };
  }

  const count = async (sql: string, id: string) =>
    (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, [id])).rows[0].n;

  async function withKmOne(userId: string) {
    const driver = await app.get(DriversService).register(userId);
    await db.query(
      `INSERT INTO public.collective_offers(driver_id,event_id,authorization_at,disclosure_version,observed_at,platform,city_ibge_code,fare_cents,payload_hash)
       VALUES($1,gen_random_uuid(),now()-interval '1 minute','synthetic',now(),'UBER','4205407',1500,repeat('a',64))`,
      [driver.id],
    );
    return driver.id;
  }

  it('erases every product, keeps other people and stock history, and blocks the old token', async () => {
    const a = await person();
    const b = await person();
    const driver = await withKmOne(a.id);
    const otherDriver = await withKmOne(b.id);
    const list = await a.call('post', '/v1/todo/shared-lists', { title: 'A' }).expect(201);
    await b.call('post', '/v1/todo/shared-lists', { title: 'B' }).expect(201);
    const organization = await b.call('post', '/commerce/organizations', { name: 'Loja B' }).expect(201);
    organizations.push(organization.body.id);
    await db.query(
      "INSERT INTO commerce.organization_members(organization_id,user_id,role) VALUES ($1,$2,'admin')",
      [organization.body.id, a.id],
    );
    const product = (
      await db.query<{ id: string }>(
        "INSERT INTO commerce.products(organization_id,name) VALUES ($1,'P') RETURNING id",
        [organization.body.id],
      )
    ).rows[0].id;
    const variant = (
      await db.query<{ id: string }>(
        `INSERT INTO commerce.product_variants(organization_id,product_id,sku,name,price_cents)
         VALUES ($1,$2,'SKU1','V',100) RETURNING id`,
        [organization.body.id, product],
      )
    ).rows[0].id;
    await a
      .call('post', `/commerce/organizations/${organization.body.id}/inventory/${variant}/movements`, {
        eventId: randomUUID(), direction: 'in', quantity: 2,
      })
      .expect(200);

    const preview = await a.call('get', '/identity/account/deletion-preview').expect(200);
    expect(preview.body).toEqual({
      products: { flow: true, kmone: true, commerce: true },
      blockers: [],
    });
    const deleted = await a
      .call('post', path, { confirmation, idToken: await google(a.subject) })
      .expect(200);
    expect(Number.isFinite(Date.parse(deleted.body.deletedAt))).toBe(true);

    const row = (await db.query('SELECT * FROM identity.users WHERE id=$1', [a.id])).rows[0];
    expect(row).toMatchObject({ email: null, display_name: null });
    expect(row.deleted_at).not.toBeNull();
    for (const table of [
      'identity.sessions WHERE user_id=$1',
      'identity.external_identities WHERE user_id=$1',
      'public.drivers WHERE user_id=$1',
      'trevvos_todo.account_links WHERE user_id=$1',
      'trevvos_todo.account_deletions WHERE user_id=$1',
      'commerce.organization_members WHERE user_id=$1',
    ])
      expect(await count(table, a.id), table).toBe(0);
    expect(await count('public.collective_offers WHERE driver_id=$1', driver)).toBe(0);
    expect(await count('trevvos_todo.lists WHERE id=$1', list.body.id)).toBe(0);
    expect(await count('commerce.inventory_movements WHERE actor_user_id=$1', a.id)).toBe(1);

    // The access token is still cryptographically valid here.
    await a.call('get', '/identity/me').expect(401);
    await a.call('get', '/v1/todo/shared-lists').expect(401);
    await a.call('post', '/commerce/organizations', { name: 'Volta' }).expect(401);
    await expect(app.get(DriversService).register(a.id)).rejects.toMatchObject({ status: 401 });

    expect(await count('public.collective_offers WHERE driver_id=$1', otherDriver)).toBe(1);
    await b.call('get', '/identity/me').expect(200);
    expect((await b.call('get', '/v1/todo/shared-lists').expect(200)).body).toHaveLength(1);

    const login = await request(app.getHttpServer())
      .post('/identity/auth/google')
      .send({ idToken: await google(a.subject) })
      .expect(200);
    const fresh = await request(app.getHttpServer())
      .get('/identity/me')
      .set('Authorization', 'Bearer ' + login.body.accessToken)
      .expect(200);
    users.push(fresh.body.id);
    expect(fresh.body.id).not.toBe(a.id);
  });

  it('blocks a sole Commerce owner until the ownership is transferred', async () => {
    const owner = await person();
    const member = await person();
    const outsider = await person();
    const { body } = await owner.call('post', '/commerce/organizations', { name: 'Loja' }).expect(201);
    organizations.push(body.id);
    await db.query(
      "INSERT INTO commerce.organization_members(organization_id,user_id,role) VALUES ($1,$2,'member')",
      [body.id, member.id],
    );
    await owner.call('post', '/v1/todo/shared-lists', { title: 'Fica' }).expect(201);
    const blocked = await owner
      .call('post', path, { confirmation, idToken: await google(owner.subject) })
      .expect(409);
    expect(blocked.body).toMatchObject({
      code: 'ACCOUNT_DELETION_BLOCKED',
      blockers: [{ code: 'COMMERCE_SOLE_OWNER', organizations: [{ id: body.id, name: 'Loja' }] }],
    });
    expect((await owner.call('get', '/v1/todo/shared-lists').expect(200)).body).toHaveLength(1);

    const ownership = `/commerce/organizations/${body.id}/ownership`;
    await member.call('post', ownership, { userId: member.id }).expect(403);
    await outsider.call('post', ownership, { userId: member.id }).expect(404);
    await owner.call('post', ownership, { userId: outsider.id }).expect(404);
    await owner.call('post', ownership, { userId: owner.id }).expect(409);
    await owner.call('post', ownership, { userId: member.id }).expect(204);
    const roles = await db.query<{ user_id: string; role: string }>(
      'SELECT user_id, role FROM commerce.organization_members WHERE organization_id=$1',
      [body.id],
    );
    expect(Object.fromEntries(roles.rows.map((r) => [r.user_id, r.role]))).toEqual({
      [owner.id]: 'admin',
      [member.id]: 'owner',
    });
    await owner.call('post', path, { confirmation, idToken: await google(owner.subject) }).expect(200);
    await member.call('get', `/commerce/organizations/${body.id}`).expect(200);
  });

  describe('with Mercado Livre channels', () => {
    const callback = '/commerce/channels/mercadolivre/oauth/callback';
    type Person = Awaited<ReturnType<typeof person>>;

    function enable(provider: () => Promise<Response>) {
      vi.stubEnv('ML_ENABLED', 'true');
      vi.stubEnv('ML_CLIENT_ID', '123');
      vi.stubEnv('ML_CLIENT_SECRET', 'fixture');
      vi.stubEnv('ML_REDIRECT_URI', 'https://example.org' + callback);
      vi.stubEnv('ML_KEY_HEX', 'b'.repeat(64));
      vi.stubGlobal('fetch', vi.fn(provider));
    }

    const grant = (seller: number) =>
      Response.json({
        user_id: seller, access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 21600,
      });

    /** Creates an organization owned by the first person, with the second as a member. */
    async function shared(owner: Person, member: Person) {
      const { body } = await owner.call('post', '/commerce/organizations', { name: 'Canal' }).expect(201);
      organizations.push(body.id);
      await db.query(
        "INSERT INTO commerce.organization_members(organization_id,user_id,role) VALUES ($1,$2,'member')",
        [body.id, member.id],
      );
      return body.id as string;
    }

    const channel = (organization: string, action: string) =>
      `/commerce/organizations/${organization}/channels/mercadolivre/${action}`;

    async function start(owner: Person, organization: string) {
      const { body } = await owner.call('post', channel(organization, 'authorize')).expect(201);
      return new URL(body.authorizationUrl).searchParams.get('state');
    }

    async function receipt(state: string | null) {
      const response = await request(app.getHttpServer())
        .get(callback)
        .query({ state, code: 'fixture-code' })
        .expect(200);
      return response.body.receipt as string;
    }

    const transfer = (from: Person, to: Person, organization: string) =>
      from.call('post', `/commerce/organizations/${organization}/ownership`, { userId: to.id }).expect(204);

    const erase = async (who: Person) =>
      who.call('post', path, { confirmation, idToken: await google(who.subject) }).expect(200);

    it('removes pending attempts and keeps the connection for the remaining owner', async () => {
      const seller = Math.floor(Math.random() * 1e12) + 1;
      enable(async () => grant(seller));
      const leaving = await person();
      const next = await person();
      const outsider = await person();
      const connected = await shared(leaving, next);
      const pending = await shared(leaving, next);
      const unrelated = await shared(next, outsider);

      await leaving
        .call('post', channel(connected, 'complete'), { receipt: await receipt(await start(leaving, connected)) })
        .expect(200);
      const state = await start(leaving, pending);
      await start(next, unrelated);
      await transfer(leaving, next, connected);
      await transfer(leaving, next, pending);
      const connection = 'SELECT * FROM commerce.ml_connections WHERE organization_id=$1';
      const before = (await db.query(connection, [connected])).rows;
      expect(await count('commerce.ml_oauth_attempts WHERE user_id=$1', leaving.id)).toBe(1);

      await erase(leaving);

      expect(await count('commerce.ml_oauth_attempts WHERE user_id=$1', leaving.id)).toBe(0);
      expect(await count('commerce.ml_oauth_attempts WHERE user_id=$1', next.id)).toBe(1);
      await request(app.getHttpServer()).get(callback).query({ state, code: 'fixture-code' }).expect(400);

      expect(before).toHaveLength(1);
      expect((await db.query(connection, [connected])).rows).toEqual(before);
      await next
        .call('get', channel(connected, 'status'))
        .expect(200, { connected: true, sellerId: String(seller) });
      await next.call('get', channel(unrelated, 'status')).expect(200, { connected: false });
      // The access token of the deleted person is still cryptographically valid here.
      for (const person of [leaving, outsider]) {
        await person.call('get', channel(connected, 'status')).expect(404);
        await person.call('post', channel(connected, 'authorize')).expect(404);
      }
    });

    it('does not connect a seller when the account is deleted during the provider call', async () => {
      const leaving = await person();
      const next = await person();
      const organization = await shared(leaving, next);
      enable(async () => {
        await transfer(leaving, next, organization);
        await erase(leaving);
        return grant(Math.floor(Math.random() * 1e12) + 1);
      });
      const proof = await receipt(await start(leaving, organization));
      await leaving.call('post', channel(organization, 'complete'), { receipt: proof }).expect(404);
      expect(await count('identity.users WHERE id=$1 AND deleted_at IS NOT NULL', leaving.id)).toBe(1);
      expect(await count('commerce.ml_connections WHERE organization_id=$1', organization)).toBe(0);
    });

    it('removes the pending attempt when a former owner is removed from the organization', async () => {
      enable(async () => grant(1));
      const former = await person();
      const owner = await person();
      const organization = await shared(former, owner);
      const proof = await receipt(await start(former, organization));
      await transfer(former, owner, organization);
      await former.call('post', channel(organization, 'complete'), { receipt: proof }).expect(403);
      await owner
        .call('delete', `/commerce/organizations/${organization}/members/${former.id}`)
        .expect(204);
      expect(await count('commerce.ml_oauth_attempts WHERE organization_id=$1', organization)).toBe(0);
    });
  });

  it('requires a fresh confirmation from the same Google account', async () => {
    const a = await person();
    const b = await person();
    await request(app.getHttpServer())
      .post(path)
      .send({ confirmation, idToken: await google(a.subject) })
      .expect(401);
    await a.call('post', path, { confirmation: 'DELETE_FLOW_ACCOUNT', idToken: 'x' }).expect(400);
    await a.call('post', path, { confirmation, idToken: await google(a.subject), userId: b.id }).expect(400);
    await a.call('post', path, { confirmation, idToken: a.subject + '|' + 'f'.repeat(64) }).expect(401);
    const other = await a
      .call('post', path, { confirmation, idToken: await google(b.subject) })
      .expect(403);
    expect(other.body.code).toBe('ACCOUNT_MISMATCH');
    await a.call('get', '/identity/me').expect(200);
    await b.call('get', '/identity/me').expect(200);
  });

  it('blocks the admin operator and rolls everything back on failure', async () => {
    const a = await person();
    await withKmOne(a.id);
    await a.call('post', '/v1/todo/shared-lists', { title: 'Fica' }).expect(201);
    const service = app.get(AccountDeletionService);
    const auth = { userId: a.id, sessionId: a.sid };
    const config = app.get(ConfigService);
    const get = config.get.bind(config);
    const operator = vi
      .spyOn(config, 'get')
      .mockImplementation(((key: string) => (key === 'KMONE_ADMIN_USER_ID' ? a.id : get(key))) as never);
    await expect(service.delete(auth, await google(a.subject))).rejects.toMatchObject({
      response: { blockers: [{ code: 'ADMIN_OPERATOR' }] },
    });
    operator.mockRestore();
    vi.spyOn(app.get(DriverAccountData), 'erase').mockRejectedValueOnce(new Error('boom'));
    await expect(service.delete(auth, await google(a.subject))).rejects.toThrow('boom');
    expect((await a.call('get', '/v1/todo/shared-lists').expect(200)).body).toHaveLength(1);
    expect((await a.call('get', '/identity/me').expect(200)).body.email).toBe(a.subject + '@example.com');
  });

  it('stays consistent when deletion races with itself and with new data', async () => {
    const service = app.get(AccountDeletionService);
    for (let round = 0; round < 5; round++) {
      const a = await person();
      const auth = { userId: a.id, sessionId: a.sid };
      const tokens = [await google(a.subject), await google(a.subject)];
      const [first, second, driver, organization] = await Promise.allSettled([
        service.delete(auth, tokens[0]),
        service.delete(auth, tokens[1]),
        app.get(DriversService).register(a.id),
        a.call('post', '/commerce/organizations', { name: 'Corrida' }),
      ]);
      const created = organization.status === 'fulfilled' && organization.value.status === 201;
      if (created) organizations.push((organization.value as { body: { id: string } }).body.id);
      const deletions = [first, second].filter((r) => r.status === 'fulfilled').length;
      for (const result of [first, second, driver])
        if (result.status === 'rejected')
          expect([401, 409]).toContain((result.reason as { status?: number }).status);
      // Either the organization came first and blocks both, or exactly one deletion wins.
      expect(deletions).toBe(created ? 0 : 1);
      if (deletions) {
        expect(await count('public.drivers WHERE user_id=$1', a.id)).toBe(0);
        expect(await count('commerce.organization_members WHERE user_id=$1', a.id)).toBe(0);
      }
    }
  });

  it('serves a deletion page whose script parses and offers both choices', async () => {
    const page = await request(app.getHttpServer()).get('/flow/account-deletion').expect(200);
    const script = page.text.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1] ?? '';
    expect(() => new Function(script)).not.toThrow();
    expect(page.text).toContain('value="flow" checked');
    expect(page.text).toContain('value="trevvos"');
  });
});

import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { it, expect } from 'vitest';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

it('keeps record sync independent, ordered and scoped to the authenticated driver', async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  const users = [randomUUID(), randomUUID()];
  await app.init();
  const db = app.get(DatabaseService);
  const tokens = app.get(AccessTokenService);
  const url = '/drivers/me/records/sync';
  const stream = randomUUID();
  const key = 'a'.repeat(64);
  const value = {
    key,
    kind: 'EXPENSE',
    atMs: 1710000000000,
    category: 'TOLL',
    cents: 1200,
  };
  const batch = { action: 'batch', seq: 1, changes: [value] };
  async function fixture(user: string) {
    const session = randomUUID();
    await db.query('INSERT INTO identity.users(id) VALUES ($1)', [user]);
    await db.query(
      "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES ($1,$2,now()+interval '1 day')",
      [session, user],
    );
    await db.query('INSERT INTO public.drivers(user_id) VALUES ($1)', [user]);
    const token = await tokens.issue(user, session);
    return (body: object) =>
      request(app.getHttpServer())
        .post(url)
        .set('Authorization', 'Bearer ' + token)
        .send({ stream, version: 1, ...body });
  }
  try {
    const a = await fixture(users[0]);
    const b = await fixture(users[1]);
    await request(app.getHttpServer()).post(url).send({}).expect(401);
    await a(batch).expect(403);
    await a({ action: 'enable' }).expect(200);
    await a(batch).expect(200);
    await a(batch).expect(200);
    await b(batch).expect(403);
    await b({ action: 'enable' }).expect(200);
    await b(batch).expect(200);
    const rows = async () =>
      (
        await db.query(
          'SELECT amount_cents::int AS cents FROM public.driver_records WHERE stream_id=$1 ORDER BY amount_cents',
          [stream],
        )
      ).rows;
    expect(await rows()).toEqual([{ cents: 1200 }, { cents: 1200 }]);
    const policy = {
      action: 'policy',
      control: 1,
      paused: true,
      marketVersion: 0,
    };
    await a(policy).expect(200);
    await a({ ...batch, seq: 2, control: 1 }).expect(409);
    expect(await rows()).toEqual([{ cents: 1200 }, { cents: 1200 }]);
    await a({ ...policy, control: 2, paused: false, marketVersion: 1 }).expect(
      200,
    );
    await a(policy).expect(409);
    await a({ ...batch, seq: 2 }).expect(409);
    await a({ ...policy, control: 3, paused: false }).expect(200);
    await a({
      ...batch,
      control: 3,
      seq: 3,
      changes: [{ ...value, cents: 1700 }],
    }).expect(200);
    await a({ ...batch, control: 3, seq: 2 }).expect(409);
    expect(await rows()).toEqual([{ cents: 1200 }, { cents: 1700 }]);
    await a({
      ...batch,
      control: 3,
      seq: 4,
      changes: [{ key, kind: 'DELETE' }],
    }).expect(200);
    expect(await rows()).toEqual([{ cents: 1200 }]);
    await a({ ...batch, control: 3, seq: 5 }).expect(200);
    await a({ action: 'revoke' }).expect(200);
    await a({ action: 'enable' }).expect(403);
    await a({ ...batch, seq: 6 }).expect(403);
    expect(await rows()).toEqual([{ cents: 1200 }]);
    const other = randomUUID();
    await b({ action: 'enable', stream: other }).expect(200);
    await b({ ...batch, stream: other }).expect(200);
    await b({ action: 'erase' }).expect(200);
    await b({ ...batch, stream: other, seq: 2 }).expect(403);
    expect(await rows()).toEqual([]);
    const fresh = randomUUID();
    await b({ action: 'enable', stream: fresh }).expect(200);
    await b({ action: 'erase' }).expect(200);
    await b({ ...batch, stream: fresh }).expect(200);
    const delayed = randomUUID();
    await a({ action: 'revoke', stream: delayed }).expect(200);
    await a({ action: 'enable', stream: delayed }).expect(403);
  } finally {
    try {
      await db.transaction(async (client) => {
        await client.query(
          'DELETE FROM public.drivers WHERE user_id=ANY($1::uuid[])',
          [users],
        );
        await client.query(
          'DELETE FROM identity.sessions WHERE user_id=ANY($1::uuid[])',
          [users],
        );
        await client.query(
          'DELETE FROM identity.users WHERE id=ANY($1::uuid[])',
          [users],
        );
      });
    } finally {
      await app.close();
    }
  }
});

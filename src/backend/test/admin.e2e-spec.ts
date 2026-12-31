import { randomBytes, randomUUID, randomInt } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { it, expect, vi } from 'vitest';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

it('scopes internal access to the panel, operator, active session and approved case', async () => {
  const actor = randomUUID(),
    other = randomUUID(),
    session = randomUUID(),
    otherSession = randomUUID();
  const key = randomBytes(32).toString('hex'),
    ticket = 'KM-' + randomInt(100000000000, 999999999999);
  vi.stubEnv('KMONE_ADMIN_ENABLED', 'true');
  vi.stubEnv('KMONE_ADMIN_USER_ID', actor);
  vi.stubEnv('KMONE_ADMIN_SUPPORT_ENABLED', 'true');
  vi.stubEnv('KMONE_ADMIN_BFF_SECRET', key);
  const ref = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = ref.createNestApplication();
  try {
    await app.init();
    const db = app.get(DatabaseService),
      tokens = app.get(AccessTokenService);
    const token = await tokens.issue(actor, session);
    const second = await tokens.issue(other, otherSession);
    const post = () => request(app.getHttpServer()).post('/admin/kmone/query');
    const call = (body: object, bearer = token) =>
      post()
        .set('Authorization', 'Bearer ' + bearer)
        .set('x-trevvos-admin', key)
        .send(body);
    const overview = { action: 'overview' };
    await post().send(overview).expect(401);
    await post()
      .set('Authorization', 'Bearer ' + token)
      .send(overview)
      .expect(403);
    await post()
      .set('Authorization', 'Bearer ' + token)
      .set('x-trevvos-admin', randomBytes(32).toString('hex'))
      .send(overview)
      .expect(403);
    try {
      await db.query('INSERT INTO identity.users(id) VALUES($1),($2)', [
        actor,
        other,
      ]);
      await db.query(
        "INSERT INTO identity.sessions(id,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour'),($3,$4,now()+interval '1 hour')",
        [session, actor, otherSession, other],
      );
      const id = randomUUID(),
        secondId = randomUUID(),
        stream = randomUUID();
      await db.query('INSERT INTO drivers(id,user_id) VALUES($1,$2),($3,$4)', [
        id,
        actor,
        secondId,
        other,
      ]);
      await call(overview, second).expect(403);
      await call(overview)
        .expect('Cache-Control', /no-store/)
        .expect(200);
      await call({ action: 'drivers', page: 1, search: 'test' }).expect(200);
      await db.query(
        "INSERT INTO driver_record_streams(driver_id,stream_id,disclosure_version,authorized_at) SELECT id,$1,'1',now() FROM drivers WHERE id=ANY($2::uuid[])",
        [stream, [id, secondId]],
      );
      await db.query(
        `INSERT INTO driver_records(driver_id,stream_id,record_key,kind,occurred_at,amount_cents,details)
 VALUES ($1,$3,repeat('a',64),'RIDE',now(),1250,'{}'),($1,$3,repeat('b',64),'RIDE',now()-interval '31 days',9900,'{}'),($2,$3,repeat('c',64),'RIDE',now(),3333,'{}')`,
        [id, secondId, stream],
      );
      const profile = await call({ action: 'profile', id }).expect(200);
      expect(profile.body.sync.records).toBe(2);
      expect(profile.body).not.toHaveProperty('summary');
      const cmd = { action: 'finance', id, ticket };
      await call(cmd).expect(403);
      await db.query(
        "INSERT INTO kmone_admin.support_access(ticket,operator_id,driver_id,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')",
        [ticket, actor, id],
      );
      await call({ ...cmd, id: secondId }).expect(403);
      const result = await call(cmd).expect(200);
      expect(result.body.summary).toEqual([
        { kind: 'RIDE', entries: 1, priced: 1, cents: '1250' },
      ]);
      await db.query(
        'UPDATE kmone_admin.support_access SET revoked_at=now() WHERE ticket=$1',
        [ticket],
      );
      await call(cmd).expect(403);
      const audit = await db.query(
        'SELECT allowed FROM kmone_admin.audit WHERE actor=$1 AND ticket=$2 ORDER BY allowed',
        [actor, ticket],
      );
      expect(audit.rows.map((row) => row.allowed)).toEqual([
        false,
        false,
        false,
        true,
      ]);
      await db.query(
        'UPDATE identity.sessions SET revoked_at=now() WHERE id=$1',
        [session],
      );
      await call(overview).expect(401);
    } finally {
      await db.transaction(async (client) => {
        const users = [[actor, other]];
        await client.query('DELETE FROM kmone_admin.audit WHERE actor=$1', [
          actor,
        ]);
        await client.query(
          'DELETE FROM drivers WHERE user_id=ANY($1::uuid[])',
          users,
        );
        await client.query(
          'DELETE FROM identity.sessions WHERE user_id=ANY($1::uuid[])',
          users,
        );
        await client.query(
          'DELETE FROM identity.users WHERE id=ANY($1::uuid[])',
          users,
        );
      });
    }
  } finally {
    vi.unstubAllEnvs();
    await app.close();
  }
});

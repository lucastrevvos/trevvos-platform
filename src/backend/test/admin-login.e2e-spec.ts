import { randomBytes, randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { it, expect, vi } from 'vitest';
import request from 'supertest';
import { AdminModule } from '../src/admin/admin.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { GoogleAuthService } from '../src/identity/auth/google-auth.service.js';
import { ConfigService } from '@nestjs/config';

it('pairs only the verified operator and requires explicit activation before issuing a session', async () => {
  const subject = randomUUID(),
    email = 'test' + subject.replaceAll('-', '') + '@gmail.com';
  const audience = 'isolated-panel.apps.googleusercontent.com',
    key = randomBytes(32).toString('hex');
  let nonce = '';
  const verifyIdToken = vi.fn(async () => ({
    issuer: 'https://accounts.google.com',
    subject,
    email,
    displayName: null,
    nonce,
  }));
  const ref = await Test.createTestingModule({ imports: [AdminModule] })
    .overrideProvider(GoogleAuthService)
    .useValue({ verifyIdToken })
    .compile();
  const app = ref.createNestApplication();
  const db = app.get(DatabaseService);
  const config = app.get(ConfigService);
  const keys = [
    'KMONE_ADMIN_BFF_SECRET',
    'KMONE_ADMIN_GOOGLE_CLIENT_ID',
    'KMONE_ADMIN_GOOGLE_EMAIL',
    'KMONE_ADMIN_ENROLL',
    'KMONE_ADMIN_ENABLED',
    'KMONE_ADMIN_USER_ID',
  ];
  const old = keys.map((k) => process.env[k]);
  try {
    await app.init();
    config.set(keys[0], key);
    config.set(keys[1], audience);
    config.set(keys[2], email);
    config.set(keys[3], 'true');
    config.set(keys[4], 'false');
    config.set(keys[5], '');
    const client = request(app.getHttpServer());
    const login = () =>
      client
        .post('/admin/kmone/login')
        .set('x-trevvos-admin', key)
        .send({ idToken: 'fixture' });
    const challenge = async () => {
      nonce = (
        await client.post('/identity/auth/challenge').send({}).expect(201)
      ).body.nonce;
    };
    await client
      .post('/admin/kmone/login')
      .send({ idToken: 'fixture' })
      .expect(403);
    config.set(keys[1], config.getOrThrow<string>('GOOGLE_CLIENT_ID'));
    await login().expect(403);
    expect(verifyIdToken).not.toHaveBeenCalled();
    config.set(keys[1], audience);
    await challenge();
    await login().expect(200, { pending: true });
    expect(verifyIdToken).toHaveBeenCalledWith('fixture', audience);
    await login().expect(401);
    const rows = await db.query(
      'SELECT user_id FROM identity.external_identities WHERE subject=$1',
      [subject],
    );
    const id = rows.rows[0].user_id;
    expect(
      (await db.query('SELECT 1 FROM identity.sessions WHERE user_id=$1', [id]))
        .rowCount,
    ).toBe(0);
    config.set(keys[5], id);
    config.set(keys[4], 'true');
    await login().expect(403);
    config.set(keys[3], 'false');
    await challenge();
    const { body } = await login().expect(200);
    expect(Object.keys(body)).toEqual(['accessToken']);
    await client
      .post('/admin/kmone/query')
      .set('x-trevvos-admin', key)
      .set('Authorization', 'Bearer ' + body.accessToken)
      .send({ action: 'overview' })
      .expect(200);
    await client
      .post('/identity/auth/logout')
      .set('Authorization', 'Bearer ' + body.accessToken)
      .send({})
      .expect(204);
  } finally {
    keys.forEach((k, i) => {
      if (old[i] === undefined) delete process.env[k];
      else process.env[k] = old[i];
    });
    try {
      await db.transaction(async (c) => {
        const id = (
          await c.query(
            'SELECT user_id FROM identity.external_identities WHERE subject=$1',
            [subject],
          )
        ).rows[0]?.user_id;
        if (!id) return;
        await c.query('DELETE FROM kmone_admin.audit WHERE actor=$1', [id]);
        await c.query(
          'DELETE FROM identity.refresh_tokens WHERE session_id IN (SELECT id FROM identity.sessions WHERE user_id=$1)',
          [id],
        );
        await c.query('DELETE FROM identity.sessions WHERE user_id=$1', [id]);
        await c.query(
          'DELETE FROM identity.external_identities WHERE user_id=$1',
          [id],
        );
        await c.query('DELETE FROM identity.users WHERE id=$1', [id]);
      });
    } finally {
      await app.close();
    }
  }
});

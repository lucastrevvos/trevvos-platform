import { createHash, randomUUID } from 'node:crypto';

import { UnauthorizedException, type INestApplication } from '@nestjs/common';

import { Test } from '@nestjs/testing';

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';

import { IdentityService } from '../src/identity/identity.service.js';
import { deriveLocalOwnerKey } from '../src/identity/local-owner-key.js';

import { GoogleAuthService } from '../src/identity/auth/google-auth.service.js';

import { AuthChallengeService } from '../src/identity/auth/auth-challenge.service.js';

import { AccessTokenService } from '../src/identity/auth/access-token.service.js';
import request from 'supertest';

describe('Google Login (integration)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let identityService: IdentityService;
  let challengeService: AuthChallengeService;
  let accessTokenService: AccessTokenService;

  const issuer = 'https://accounts.google.com';

  const subjects: string[] = [];
  const hashes: string[] = [];

  const verifyIdToken = vi.fn<GoogleAuthService['verifyIdToken']>();

  function createIdentity(nonce: string | null) {
    const subject = randomUUID();

    subjects.push(subject);

    return {
      issuer,
      subject,
      email: `${subject}@example.com`,
      displayName: 'Google Test User',
      nonce,
    };
  }

  async function issueChallenge(): Promise<string> {
    const nonce = await challengeService.issue();

    hashes.push(createHash('sha256').update(nonce).digest('hex'));

    return nonce;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleAuthService)
      .useValue({ verifyIdToken })
      .compile();

    app = moduleRef.createNestApplication();

    await app.init();

    database = app.get(DatabaseService);
    identityService = app.get(IdentityService);
    challengeService = app.get(AuthChallengeService);
    accessTokenService = app.get(AccessTokenService);
  });

  beforeEach(() => {
    verifyIdToken.mockReset();
  });

  afterAll(async () => {
    if (!app) return;

    try {
      if (database) {
        await database.transaction(async (client) => {
          const result = await client.query<{
            user_id: string;
          }>(
            `SELECT DISTINCT user_id
             FROM identity.external_identities
             WHERE issuer = $1
               AND subject = ANY($2::text[])`,
            [issuer, subjects],
          );

          const userIds = result.rows.map((row) => row.user_id);

          await client.query(
            `DELETE FROM identity.refresh_tokens
             WHERE session_id IN (
               SELECT id FROM identity.sessions
               WHERE user_id = ANY($1::uuid[])
             )`,
            [userIds],
          );

          await client.query(
            `DELETE FROM identity.sessions
             WHERE user_id = ANY($1::uuid[])`,
            [userIds],
          );

          await client.query(
            `DELETE FROM identity.external_identities
             WHERE issuer = $1
               AND subject = ANY($2::text[])`,
            [issuer, subjects],
          );

          await client.query(
            `DELETE FROM identity.users
             WHERE id = ANY($1::uuid[])`,
            [userIds],
          );

          await client.query(
            `DELETE FROM identity.auth_challenges
             WHERE nonce_hash = ANY($1::text[])`,
            [hashes],
          );
        });
      }
    } finally {
      await app.close();
    }
  });

  it('should authenticate a Google user', async () => {
    const nonce = await issueChallenge();

    const identity = createIdentity(nonce);

    verifyIdToken.mockResolvedValue(identity);

    const tokens = await identityService.loginWithGoogle(
      'mock-google-id-token',
    );

    const payload = await accessTokenService.verify(tokens.accessToken);

    const result = await database.query<{
      user_id: string;
    }>(
      `SELECT ei.user_id
       FROM identity.external_identities ei
       INNER JOIN identity.sessions s
         ON s.user_id = ei.user_id
       WHERE ei.issuer = $1
         AND ei.subject = $2
         AND s.id = $3`,
      [identity.issuer, identity.subject, payload.sid],
    );

    expect(result.rows).toEqual([{ user_id: payload.sub }]);

    expect(tokens.refreshToken).toMatch(/^[a-f0-9]{64}$/);

    expect(verifyIdToken).toHaveBeenCalledWith('mock-google-id-token');
  });

  it('should reject a replayed Google login', async () => {
    const nonce = await issueChallenge();

    const identity = createIdentity(nonce);

    verifyIdToken.mockResolvedValue(identity);

    const tokens = await identityService.loginWithGoogle(
      'mock-google-id-token',
    );

    const payload = await accessTokenService.verify(tokens.accessToken);

    await expect(
      identityService.loginWithGoogle('mock-google-id-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const result = await database.query<{
      total: number;
    }>(
      `SELECT COUNT(*)::int AS total
       FROM identity.sessions
       WHERE user_id = $1`,
      [payload.sub],
    );

    expect(result.rows[0]?.total).toBe(1);
  });

  it('should reject an invalid Google ID token', async () => {
    verifyIdToken.mockRejectedValue(new Error('Invalid Google token'));

    await expect(
      identityService.loginWithGoogle('invalid-google-id-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('should reject a Google ID token without nonce', async () => {
    verifyIdToken.mockResolvedValue(createIdentity(null));

    await expect(
      identityService.loginWithGoogle('mock-google-id-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('should preserve user identity across different logins', async () => {
    const firstNonce = await issueChallenge();
    const secondNonce = await issueChallenge();

    const identity = createIdentity(firstNonce);

    verifyIdToken.mockResolvedValueOnce(identity);

    const first = await identityService.loginWithGoogle(
      'first-google-id-token',
    );

    verifyIdToken.mockResolvedValueOnce({
      ...identity,
      nonce: secondNonce,
    });

    const second = await identityService.loginWithGoogle(
      'second-google-id-token',
    );

    const firstPayload = await accessTokenService.verify(first.accessToken);

    const secondPayload = await accessTokenService.verify(second.accessToken);

    expect(secondPayload.sub).toBe(firstPayload.sub);

    expect(secondPayload.sid).not.toBe(firstPayload.sid);
  });

  it('should complete the authentication HTTP lifecycle', async () => {
    const challengeResponse = await request(app.getHttpServer())
      .post('/identity/auth/challenge')
      .expect(201);

    const nonce: string = challengeResponse.body.nonce;

    expect(nonce).toMatch(/^[a-f0-9]{64}$/);

    hashes.push(createHash('sha256').update(nonce).digest('hex'));

    const identity = createIdentity(nonce);

    verifyIdToken.mockResolvedValue(identity);

    const loginResponse = await request(app.getHttpServer())
      .post('/identity/auth/google')
      .send({
        idToken: 'mock-google-id-token',
      })
      .expect(200)
      .expect('Cache-Control', 'no-store');

    const accessToken: string = loginResponse.body.accessToken;

    const refreshToken: string = loginResponse.body.refreshToken;

    const payload = await accessTokenService.verify(accessToken);

    const meResponse = await request(app.getHttpServer())
      .get('/identity/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(meResponse.body).toEqual({
      id: payload.sub,
      email: identity.email,
      displayName: identity.displayName,
      createdAt: expect.any(String),
      localOwnerKey: deriveLocalOwnerKey(identity.issuer, identity.subject),
    });

    const refreshResponse = await request(app.getHttpServer())
      .post('/identity/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    const nextAccessToken: string = refreshResponse.body.accessToken;

    const nextRefreshToken: string = refreshResponse.body.refreshToken;

    expect(nextRefreshToken).not.toBe(refreshToken);

    const nextPayload = await accessTokenService.verify(nextAccessToken);

    expect(nextPayload.sid).toBe(payload.sid);
    expect(nextPayload.sub).toBe(payload.sub);

    await request(app.getHttpServer())
      .post('/identity/auth/logout')
      .set('Authorization', `Bearer ${nextAccessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .post('/identity/auth/refresh')
      .send({
        refreshToken: nextRefreshToken,
      })
      .expect(401);
  });

  it('should reject an invalid Google login body', async () => {
    await request(app.getHttpServer())
      .post('/identity/auth/google')
      .send({ idToken: 12345 })
      .expect(400);

    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('should reject unexpected login properties', async () => {
    await request(app.getHttpServer())
      .post('/identity/auth/google')
      .send({
        idToken: 'mock-google-id-token',
        isAdmin: true,
      })
      .expect(400);

    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('should protect authenticated endpoints', async () => {
    await request(app.getHttpServer()).get('/identity/me').expect(401);

    await request(app.getHttpServer())
      .post('/identity/auth/logout')
      .expect(401);
  });
});

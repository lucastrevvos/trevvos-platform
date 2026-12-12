import { randomUUID } from 'node:crypto';

import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';

import { SessionService } from '../src/identity/session.service.js';

import { AccessTokenService } from '../src/identity/auth/access-token.service.js';
import { RefreshTokenService } from '../src/identity/auth/refresh-token.service.js';

import {
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../src/identity/ports/session.repository.js';

describe('SessionService (e2e)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let sessionService: SessionService;
  let accessTokenService: AccessTokenService;
  let refreshTokenService: RefreshTokenService;
  let repository: SessionRepository;

  const userId = randomUUID();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    await app.init();

    database = app.get(DatabaseService);
    sessionService = app.get(SessionService);
    accessTokenService = app.get(AccessTokenService);
    refreshTokenService = app.get(RefreshTokenService);

    repository = app.get<SessionRepository>(SESSION_REPOSITORY);

    await database.query(
      `INSERT INTO identity.users (id)
       VALUES ($1)`,
      [userId],
    );
  });

  afterAll(async () => {
    if (!app) return;

    try {
      if (database) {
        await database.query(
          `DELETE FROM identity.refresh_tokens
           WHERE session_id IN (
             SELECT id
             FROM identity.sessions
             WHERE user_id = $1
           )`,
          [userId],
        );

        await database.query(
          `DELETE FROM identity.sessions
           WHERE user_id = $1`,
          [userId],
        );

        await database.query(
          `DELETE FROM identity.users
           WHERE id = $1`,
          [userId],
        );
      }
    } finally {
      await app.close();
    }
  });

  it('should create a session and issue a token pair', async () => {
    const tokens = await sessionService.create(userId);

    const payload = await accessTokenService.verify(tokens.accessToken);

    const refreshTokenHash = refreshTokenService.hash(tokens.refreshToken);

    expect(payload.sub).toBe(userId);

    expect(tokens.refreshToken).toMatch(/^[a-f0-9]{64}$/);

    const result = await database.query<{
      user_id: string;
      token_hash: string;
      created_at: Date;
      expires_at: Date;
      revoked_at: Date | null;
      consumed_at: Date | null;
    }>(
      `SELECT
         s.user_id,
         s.created_at,
         s.expires_at,
         s.revoked_at,
         rt.token_hash,
         rt.consumed_at
       FROM identity.sessions s
       INNER JOIN identity.refresh_tokens rt
         ON rt.session_id = s.id
       WHERE s.id = $1`,
      [payload.sid],
    );

    expect(result.rows).toHaveLength(1);

    const session = result.rows[0]!;

    expect(session.user_id).toBe(userId);

    expect(session.token_hash).toBe(refreshTokenHash);

    expect(session.token_hash).not.toBe(tokens.refreshToken);

    expect(session.revoked_at).toBeNull();
    expect(session.consumed_at).toBeNull();

    const duration =
      session.expires_at.getTime() - session.created_at.getTime();

    expect(duration).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('should roll back session creation when token persistence fails', async () => {
    const countSessions = async () => {
      const result = await database.query<{
        total: number;
      }>(
        `SELECT COUNT(*)::int AS total
         FROM identity.sessions
         WHERE user_id = $1`,
        [userId],
      );

      return result.rows[0]!.total;
    };

    const before = await countSessions();

    await expect(
      repository.create(userId, 'invalid-hash'),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'chk_refresh_token_hash',
    });

    const after = await countSessions();

    expect(after).toBe(before);
  });

  it('should rotate a refresh token', async () => {
    const original = await sessionService.create(userId);

    const originalPayload = await accessTokenService.verify(
      original.accessToken,
    );

    const renewed = await sessionService.refresh(original.refreshToken);

    const renewedPayload = await accessTokenService.verify(renewed.accessToken);

    expect(renewed.refreshToken).not.toBe(original.refreshToken);

    expect(renewedPayload.sub).toBe(userId);

    expect(renewedPayload.sid).toBe(originalPayload.sid);

    const originalHash = refreshTokenService.hash(original.refreshToken);

    const renewedHash = refreshTokenService.hash(renewed.refreshToken);

    const result = await database.query<{
      token_hash: string;
      consumed_at: Date | null;
    }>(
      `SELECT token_hash, consumed_at
     FROM identity.refresh_tokens
     WHERE session_id = $1`,
      [originalPayload.sid],
    );

    expect(result.rows).toHaveLength(2);

    expect(result.rows).toEqual(
      expect.arrayContaining([
        {
          token_hash: originalHash,
          consumed_at: expect.any(Date),
        },
        {
          token_hash: renewedHash,
          consumed_at: null,
        },
      ]),
    );
  });

  it('should revoke a session when a consumed token is reused', async () => {
    const original = await sessionService.create(userId);

    const payload = await accessTokenService.verify(original.accessToken);

    const renewed = await sessionService.refresh(original.refreshToken);

    await expect(
      sessionService.refresh(original.refreshToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const result = await database.query<{
      revoked_at: Date | null;
    }>(
      `SELECT revoked_at
     FROM identity.sessions
     WHERE id = $1`,
      [payload.sid],
    );

    expect(result.rows[0]?.revoked_at).toBeInstanceOf(Date);

    await expect(
      sessionService.refresh(renewed.refreshToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('should allow only one concurrent rotation', async () => {
    const original = await sessionService.create(userId);

    const payload = await accessTokenService.verify(original.accessToken);

    const results = await Promise.allSettled([
      sessionService.refresh(original.refreshToken),
      sessionService.refresh(original.refreshToken),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');

    const rejected = results.filter((result) => result.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    expect(rejected[0]?.reason).toBeInstanceOf(UnauthorizedException);

    const result = await database.query<{
      revoked_at: Date | null;
      total: number;
    }>(
      `SELECT
       s.revoked_at,
       COUNT(rt.token_hash)::int AS total
     FROM identity.sessions s
     INNER JOIN identity.refresh_tokens rt
       ON rt.session_id = s.id
     WHERE s.id = $1
     GROUP BY s.id`,
      [payload.sid],
    );

    expect(result.rows[0]?.total).toBe(2);

    expect(result.rows[0]?.revoked_at).toBeInstanceOf(Date);
  });

  it('should revoke a session and prevent token renewal', async () => {
    const tokens = await sessionService.create(userId);

    const payload = await accessTokenService.verify(tokens.accessToken);

    await sessionService.revoke(userId, payload.sid);

    const result = await database.query<{
      revoked_at: Date | null;
    }>(
      `SELECT revoked_at
     FROM identity.sessions
     WHERE id = $1`,
      [payload.sid],
    );

    expect(result.rows[0]?.revoked_at).toBeInstanceOf(Date);

    await expect(
      sessionService.refresh(tokens.refreshToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('should revoke a session idempotently', async () => {
    const tokens = await sessionService.create(userId);

    const payload = await accessTokenService.verify(tokens.accessToken);

    const findRevokedAt = async () => {
      const result = await database.query<{
        revoked_at: string | null;
      }>(
        `SELECT revoked_at::text AS revoked_at
       FROM identity.sessions
       WHERE id = $1`,
        [payload.sid],
      );

      return result.rows[0]?.revoked_at;
    };

    await sessionService.revoke(userId, payload.sid);

    const firstRevocation = await findRevokedAt();

    expect(firstRevocation).toBeTypeOf('string');

    await sessionService.revoke(userId, payload.sid);

    const secondRevocation = await findRevokedAt();

    expect(secondRevocation).toBe(firstRevocation);
  });

  it('should not revoke another user session', async () => {
    const tokens = await sessionService.create(userId);

    const payload = await accessTokenService.verify(tokens.accessToken);

    const anotherUserId = randomUUID();

    await sessionService.revoke(anotherUserId, payload.sid);

    const result = await database.query<{
      revoked_at: Date | null;
    }>(
      `SELECT revoked_at
     FROM identity.sessions
     WHERE id = $1`,
      [payload.sid],
    );

    expect(result.rows[0]?.revoked_at).toBeNull();

    const renewed = await sessionService.refresh(tokens.refreshToken);

    expect(renewed.refreshToken).not.toBe(tokens.refreshToken);
  });

  it('should reject refresh from an expired session', async () => {
    const tokens = await sessionService.create(userId);

    const payload = await accessTokenService.verify(tokens.accessToken);

    await database.query(
      `UPDATE identity.sessions
     SET
       created_at = NOW() - INTERVAL '31 days',
       expires_at = NOW() - INTERVAL '1 day'
     WHERE id = $1`,
      [payload.sid],
    );

    await expect(
      sessionService.refresh(tokens.refreshToken),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const result = await database.query<{
      total: number;
    }>(
      `SELECT COUNT(*)::int AS total
     FROM identity.refresh_tokens
     WHERE session_id = $1`,
      [payload.sid],
    );

    expect(result.rows[0]?.total).toBe(1);
  });

  it('should preserve the absolute session expiration after refresh', async () => {
    const tokens = await sessionService.create(userId);

    const payload = await accessTokenService.verify(tokens.accessToken);

    const before = await database.query<{
      expires_at: string;
    }>(
      `SELECT expires_at::text AS expires_at
     FROM identity.sessions
     WHERE id = $1`,
      [payload.sid],
    );

    expect(before.rows[0]).toBeDefined();

    await sessionService.refresh(tokens.refreshToken);

    const after = await database.query<{
      expires_at: string;
    }>(
      `SELECT expires_at::text AS expires_at
     FROM identity.sessions
     WHERE id = $1`,
      [payload.sid],
    );

    expect(after.rows[0]).toEqual(before.rows[0]);
  });
});

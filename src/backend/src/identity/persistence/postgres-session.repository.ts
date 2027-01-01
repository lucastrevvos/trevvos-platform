import { Injectable } from '@nestjs/common';

import { rejectDeletedUser } from '../deleted-user.js';
import { DatabaseService } from '../../database/database.service.js';

import type { SessionRepository } from '../ports/session.repository.js';

import type { Session, RotationResult } from '../session.types.js';

@Injectable()
export class PostgresSessionRepository implements SessionRepository {
  constructor(private readonly database: DatabaseService) {}

  async revoke(userId: string, sessionId: string): Promise<void> {
    await this.database.query(
      `UPDATE identity.sessions
     SET revoked_at = clock_timestamp()
     WHERE id = $1
       AND user_id = $2
       AND revoked_at IS NULL`,
      [sessionId, userId],
    );
  }

  async rotate(
    currentTokenHash: string,
    nextTokenHash: string,
  ): Promise<RotationResult> {
    return this.database.transaction<RotationResult>(async (client) => {
      const locked = await client.query<Session>(
        `SELECT
           s.id,
           s.user_id AS "userId",
           s.created_at AS "createdAt",
           s.expires_at AS "expiresAt",
           s.revoked_at AS "revokedAt"
         FROM identity.sessions s
         INNER JOIN identity.refresh_tokens rt
           ON rt.session_id = s.id
         WHERE rt.token_hash = $1
         FOR UPDATE OF s`,
        [currentTokenHash],
      );

      const session = locked.rows[0];

      if (!session || session.revokedAt) {
        return { status: 'invalid' };
      }

      const result = await client.query<{
        consumed_at: Date | null;
        expired: boolean;
      }>(
        `SELECT
           rt.consumed_at,
           s.expires_at <= clock_timestamp()
             AS expired
         FROM identity.refresh_tokens rt
         INNER JOIN identity.sessions s
           ON s.id = rt.session_id
         WHERE rt.token_hash = $1`,
        [currentTokenHash],
      );

      const token = result.rows[0];

      if (!token || token.expired) {
        return { status: 'invalid' };
      }

      if (token.consumed_at) {
        await client.query(
          `UPDATE identity.sessions
           SET revoked_at = clock_timestamp()
           WHERE id = $1`,
          [session.id],
        );

        return { status: 'reused' };
      }

      await client.query(
        `UPDATE identity.refresh_tokens
         SET consumed_at = clock_timestamp()
         WHERE token_hash = $1`,
        [currentTokenHash],
      );

      await client.query(
        `INSERT INTO identity.refresh_tokens (
           token_hash,
           session_id,
           created_at
         )
         VALUES ($1, $2, clock_timestamp())`,
        [nextTokenHash, session.id],
      );

      return {
        status: 'rotated',
        session,
      };
    });
  }

  async create(userId: string, refreshTokenHash: string): Promise<Session> {
    return this.database.transaction(async (client) => {
      const result = await client.query<Session>(
        `INSERT INTO identity.sessions (
           user_id,
           expires_at
         )
         VALUES (
           $1,
           NOW() + INTERVAL '720 hours'
         )
         RETURNING
           id,
           user_id AS "userId",
           created_at AS "createdAt",
           expires_at AS "expiresAt",
           revoked_at AS "revokedAt"`,
        [userId],
      );

      const session = result.rows[0];

      if (!session) {
        throw new Error('Failed to create session');
      }

      await client.query(
        `INSERT INTO identity.refresh_tokens (
           token_hash,
           session_id
         )
         VALUES ($1, $2)`,
        [refreshTokenHash, session.id],
      );

      return session;
    }).catch(rejectDeletedUser);
  }
}

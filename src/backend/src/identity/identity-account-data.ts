import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuthenticationContext } from './auth/authentication.guard.js';

@Injectable()
export class IdentityAccountData {
  /**
   * Locks the account and then its sessions. Products lock a session before their own
   * rows, so taking sessions first here avoids deadlocks with requests in progress.
   */
  async lock(tx: PoolClient, auth: AuthenticationContext): Promise<void> {
    const user = await tx.query(
      'SELECT 1 FROM identity.users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',
      [auth.userId],
    );
    await tx.query(
      'SELECT 1 FROM identity.sessions WHERE user_id=$1 ORDER BY id FOR UPDATE',
      [auth.userId],
    );
    if (!user.rowCount || !(await this.isActive(tx, auth)))
      throw new UnauthorizedException();
  }

  async isActive(tx: PoolClient, auth: AuthenticationContext) {
    const session = await tx.query(
      `SELECT 1 FROM identity.sessions WHERE id=$1 AND user_id=$2
       AND revoked_at IS NULL AND expires_at > clock_timestamp()`,
      [auth.sessionId, auth.userId],
    );
    return session.rowCount === 1;
  }

  async owns(
    tx: PoolClient,
    userId: string,
    identity: { issuer: string; subject: string },
  ) {
    const result = await tx.query(
      `SELECT 1 FROM identity.external_identities
       WHERE user_id=$1 AND issuer=$2 AND subject=$3`,
      [userId, identity.issuer, identity.subject],
    );
    return result.rowCount === 1;
  }

  async erase(tx: PoolClient, userId: string): Promise<Date> {
    await tx.query(
      `DELETE FROM identity.refresh_tokens WHERE session_id IN
       (SELECT id FROM identity.sessions WHERE user_id=$1)`,
      [userId],
    );
    await tx.query('DELETE FROM identity.sessions WHERE user_id=$1', [userId]);
    await tx.query(
      'DELETE FROM identity.external_identities WHERE user_id=$1',
      [userId],
    );
    const result = await tx.query<{ deleted_at: Date }>(
      `UPDATE identity.users SET email=NULL, display_name=NULL,
       deleted_at=clock_timestamp() WHERE id=$1 RETURNING deleted_at`,
      [userId],
    );
    return result.rows[0].deleted_at;
  }
}

import type { PoolClient } from 'pg';
import type { AuthenticationContext } from './auth/authentication.guard.js';
export async function activeAdminSession(
  db: PoolClient,
  auth: AuthenticationContext,
) {
  const result = await db.query(
    'SELECT 1 FROM identity.sessions WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()',
    [auth.sessionId, auth.userId],
  );
  return result.rowCount === 1;
}
// Identity owns the projection. Never expose provider IDs or session material.
export const adminUsers =
  '(SELECT id, display_name, email FROM identity.users)';

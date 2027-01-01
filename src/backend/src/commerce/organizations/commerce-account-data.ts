import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AccountData } from '../../account-deletion/account-data.js';

@Injectable()
export class CommerceAccountData implements AccountData {
  async hasData(tx: PoolClient, userId: string) {
    const result = await tx.query(
      'SELECT 1 FROM commerce.organization_members WHERE user_id=$1 LIMIT 1',
      [userId],
    );
    return result.rowCount === 1;
  }

  /** Locks memberships in the same order as an ownership transfer. */
  async lock(tx: PoolClient, userId: string) {
    await tx.query(
      `SELECT 1 FROM commerce.organization_members
       WHERE user_id=$1 OR (role='owner' AND organization_id IN
         (SELECT organization_id FROM commerce.organization_members WHERE user_id=$1))
       ORDER BY organization_id, user_id FOR UPDATE`,
      [userId],
    );
  }

  async soleOwned(tx: PoolClient, userId: string) {
    const result = await tx.query<{ id: string; name: string }>(
      `SELECT o.id, o.name FROM commerce.organization_members m
       JOIN commerce.organizations o ON o.id=m.organization_id
       WHERE m.user_id=$1 AND m.role='owner' AND NOT EXISTS (
         SELECT 1 FROM commerce.organization_members x
         WHERE x.organization_id=m.organization_id AND x.role='owner' AND x.user_id<>$1)
       ORDER BY o.name, o.id`,
      [userId],
    );
    return result.rows;
  }

  /** Stock history keeps the actor UUID, which no longer identifies a person. */
  async erase(tx: PoolClient, userId: string) {
    await tx.query(
      'DELETE FROM commerce.organization_members WHERE user_id=$1',
      [userId],
    );
  }
}

import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AccountData } from '../account-deletion/account-data.js';

@Injectable()
export class DriverAccountData implements AccountData {
  async hasData(tx: PoolClient, userId: string) {
    const result = await tx.query(
      'SELECT 1 FROM public.drivers WHERE user_id=$1',
      [userId],
    );
    return result.rowCount === 1;
  }

  /** Offers must be erased first. Records and support access follow by cascade. */
  async erase(tx: PoolClient, userId: string) {
    await tx.query('DELETE FROM public.drivers WHERE user_id=$1', [userId]);
  }
}

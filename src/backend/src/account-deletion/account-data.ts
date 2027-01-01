import type { PoolClient } from 'pg';

export type DeletionBlocker =
  | {
      code: 'COMMERCE_SOLE_OWNER';
      organizations: { id: string; name: string }[];
    }
  | { code: 'ADMIN_OPERATOR' };

/** Each product erases only its own tables, inside the transaction it receives. */
export interface AccountData {
  hasData(tx: PoolClient, userId: string): Promise<boolean>;
  erase(tx: PoolClient, userId: string): Promise<void>;
}

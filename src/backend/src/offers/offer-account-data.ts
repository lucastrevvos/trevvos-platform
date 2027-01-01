import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

@Injectable()
export class OfferAccountData {
  async erase(tx: PoolClient, userId: string) {
    // Lock the driver so an offer in progress cannot be inserted between both deletions.
    await tx.query(
      'SELECT 1 FROM public.drivers WHERE user_id=$1 FOR UPDATE',
      [userId],
    );
    await tx.query(
      `DELETE FROM public.collective_offers WHERE driver_id IN
       (SELECT id FROM public.drivers WHERE user_id=$1)`,
      [userId],
    );
  }
}

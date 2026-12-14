import { Injectable } from '@nestjs/common';
import { randomBytes, createHash } from 'node:crypto';

import { DatabaseService } from '../../database/database.service.js';

@Injectable()
export class AuthChallengeService {
  constructor(private readonly database: DatabaseService) {}

  async issue(): Promise<string> {
    const nonce = randomBytes(32).toString('hex');

    const nonceHash = this.hash(nonce);

    await this.database.query(
      `INSERT INTO identity.auth_challenges (
         nonce_hash,
         expires_at
       )
       VALUES (
         $1,
         NOW() + INTERVAL '5 minutes'
       )`,
      [nonceHash],
    );

    return nonce;
  }

  async consume(nonce: string): Promise<boolean> {
    if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) {
      return false;
    }

    const nonceHash = this.hash(nonce);

    const result = await this.database.query(
      `UPDATE identity.auth_challenges
       SET consumed_at = clock_timestamp()
       WHERE nonce_hash = $1
         AND consumed_at IS NULL
         AND expires_at > clock_timestamp()`,
      [nonceHash],
    );

    return result.rowCount === 1;
  }

  private hash(nonce: string): string {
    return createHash('sha256').update(nonce).digest('hex');
  }
}

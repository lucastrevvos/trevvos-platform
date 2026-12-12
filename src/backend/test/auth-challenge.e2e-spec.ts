import { randomBytes, createHash } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';

import { DatabaseService } from '../src/database/database.service.js';

import { AuthChallengeService } from '../src/identity/auth/auth-challenge.service.js';

describe('AuthChallengeService (e2e)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let service: AuthChallengeService;

  const hashes: string[] = [];

  async function createChallenge(): Promise<string> {
    const nonce = await service.issue();

    const hash = createHash('sha256').update(nonce).digest('hex');

    hashes.push(hash);

    return nonce;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    await app.init();

    database = app.get(DatabaseService);
    service = app.get(AuthChallengeService);
  });

  afterAll(async () => {
    if (!app) return;

    try {
      if (database) {
        await database.query(
          `DELETE FROM identity.auth_challenges
           WHERE nonce_hash = ANY($1::text[])`,
          [hashes],
        );
      }
    } finally {
      await app.close();
    }
  });

  it('should issue and consume a challenge only once', async () => {
    const nonce = await createChallenge();

    expect(nonce).toMatch(/^[a-f0-9]{64}$/);

    expect(await service.consume(nonce)).toBe(true);

    expect(await service.consume(nonce)).toBe(false);
  });

  it('should reject an unknown challenge', async () => {
    const nonce = randomBytes(32).toString('hex');

    expect(await service.consume(nonce)).toBe(false);
  });

  it('should reject an expired challenge', async () => {
    const nonce = await createChallenge();

    const hash = createHash('sha256').update(nonce).digest('hex');

    await database.query(
      `UPDATE identity.auth_challenges
       SET
         created_at = NOW() - INTERVAL '10 minutes',
         expires_at = NOW() - INTERVAL '5 minutes'
       WHERE nonce_hash = $1`,
      [hash],
    );

    expect(await service.consume(nonce)).toBe(false);
  });

  it('should allow only one concurrent consumption', async () => {
    const nonce = await createChallenge();

    const results = await Promise.all([
      service.consume(nonce),
      service.consume(nonce),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);

    expect(results.filter((result) => !result)).toHaveLength(1);
  });
});

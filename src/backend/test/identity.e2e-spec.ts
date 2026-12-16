import { randomUUID } from 'node:crypto';

import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import {
  IDENTITY_REPOSITORY,
  type IdentityRepository,
} from '../src/identity/ports/identity.repository.js';

import type { ExternalIdentity } from '../src/identity/identity.types.js';

describe('IdentityRepository', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let repository: IdentityRepository;

  const issuer = 'https://accounts.google.com';
  const subjects: string[] = [];

  function createIdentity(): ExternalIdentity {
    const subject = randomUUID();

    subjects.push(subject);

    return {
      issuer,
      subject,
      email: `${subject}@example.com`,
      displayName: 'Test User',
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    await app.init();

    database = app.get(DatabaseService);
    repository = app.get<IdentityRepository>(IDENTITY_REPOSITORY);
  });

  afterAll(async () => {
    if (!app) return;

    try {
      if (database) {
        const result = await database.query<{
          user_id: string;
        }>(
          `DELETE FROM identity.external_identities
           WHERE issuer = $1
             AND subject = ANY($2::text[])
           RETURNING user_id`,
          [issuer, subjects],
        );

        for (const row of result.rows) {
          await database.query('DELETE FROM identity.users WHERE id = $1', [
            row.user_id,
          ]);
        }

        // Remove eventuais usuários órfãos dos testes.
        await database.query(
          `DELETE FROM identity.users u
           WHERE u.email = ANY($1::text[])
             AND NOT EXISTS (
               SELECT 1
               FROM identity.external_identities ei
               WHERE ei.user_id = u.id
             )`,
          [subjects.map((s) => `${s}@example.com`)],
        );
      }
    } finally {
      await app.close();
    }
  });

  it('should provision a new user', async () => {
    const identity = createIdentity();

    const user = await repository.provision(identity);

    expect(user.id).toBeDefined();
    expect(user.email).toBe(identity.email);
    expect(user.displayName).toBe(identity.displayName);
    expect(user.createdAt).toBeInstanceOf(Date);
  });

  it('should return the same user on repeated provisioning', async () => {
    const identity = createIdentity();

    const first = await repository.provision(identity);
    const second = await repository.provision(identity);

    expect(second.id).toBe(first.id);
  });

  it('derives a stable local owner key from the verified Google subject, not email', async () => {
    const first = createIdentity();
    const second = { ...createIdentity(), email: first.email };
    const a = await repository.provision(first);
    const b = await repository.provision(second);
    const keyA = (await repository.findById(a.id))?.localOwnerKey;
    const keyB = (await repository.findById(b.id))?.localOwnerKey;
    expect(keyA).toMatch(/^[a-f0-9]{64}$/);
    expect(keyB).toMatch(/^[a-f0-9]{64}$/);
    expect(keyA).not.toBe(keyB);
    expect((await repository.findById(a.id))?.localOwnerKey).toBe(keyA);
    await database.query('UPDATE identity.users SET email = $1 WHERE id = $2', ['changed@example.com', a.id]);
    expect((await repository.findById(a.id))?.localOwnerKey).toBe(keyA);
  });

  it('should provision only one user concurrently', async () => {
    const identity = createIdentity();

    const [first, second] = await Promise.all([
      repository.provision(identity),
      repository.provision(identity),
    ]);

    expect(second.id).toBe(first.id);

    const users = await database.query(
      `SELECT id
       FROM identity.users
       WHERE email = $1`,
      [identity.email],
    );

    expect(users.rows).toEqual([{ id: first.id }]);

    const identities = await database.query(
      `SELECT user_id
       FROM identity.external_identities
       WHERE issuer = $1
         AND subject = $2`,
      [identity.issuer, identity.subject],
    );

    expect(identities.rows).toEqual([{ user_id: first.id }]);
  });
});

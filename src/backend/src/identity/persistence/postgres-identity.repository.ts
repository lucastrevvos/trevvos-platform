import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/database.service.js';
import { ExternalIdentity, User } from '../identity.types.js';

import type { IdentityRepository } from '../ports/identity.repository.js';

@Injectable()
export class PostgresIdentityRepository implements IdentityRepository {
  constructor(private readonly database: DatabaseService) {}

  async findById(id: string): Promise<User | undefined> {
    const result = await this.database.query<User>(
      `SELECT
       id,
       email,
       display_name AS "displayName",
       created_at AS "createdAt"
     FROM identity.users
     WHERE id = $1`,
      [id],
    );

    const user = result.rows[0];
    if (!user) return undefined;

    // Derive only from a verified external identity, not email or a database UUID.
    // The digest is for local history continuity, never for authentication.
    const identities = await this.database.query<{ subject: string }>(
      `SELECT subject FROM identity.external_identities
       WHERE user_id = $1 AND issuer = $2 LIMIT 2`,
      [id, 'https://accounts.google.com'],
    );
    const localOwnerKey = identities.rows.length === 1
      ? createHash('sha256')
          .update(JSON.stringify(['kmone-local-owner-v2', 'https://accounts.google.com', identities.rows[0].subject]))
          .digest('hex')
      : null;
    return { ...user, localOwnerKey };
  }

  async provision(identity: ExternalIdentity): Promise<User> {
    const existingUser = await this.findByIdentity(identity);

    if (existingUser) {
      return existingUser;
    }

    try {
      return await this.database.transaction(async (client) => {
        const result = await client.query<User>(
          `INSERT INTO identity.users (
                    email,
                    display_name
                  ) VALUES ($1, $2)
                    RETURNING
                        id,
                        email,
                        display_name AS "displayName",
                        created_at AS "createdAt"`,
          [identity.email, identity.displayName],
        );

        const user = result.rows[0];

        if (!user) {
          throw new Error('Failed to create user');
        }

        await client.query(
          `INSERT INTO identity.external_identities (
                    user_id,
                    issuer,
                    subject
                  )
                    VALUES ($1, $2, $3)`,
          [user.id, identity.issuer, identity.subject],
        );

        return user;
      });
    } catch (error) {
      if (!this.isIdentityConflict(error)) {
        throw error;
      }

      const user = await this.findByIdentity(identity);

      if (!user) {
        throw error;
      }

      return user;
    }
  }

  private async findByIdentity(
    identity: ExternalIdentity,
  ): Promise<User | undefined> {
    const result = await this.database.query<User>(
      `SELECT
                u.id,
                u.email,
                u.display_name AS "displayName",
                u.created_at AS "createdAt"
            FROM identity.users u
            INNER JOIN identity.external_identities ei
                ON ei.user_id = u.id
            WHERE ei.issuer = $1
                AND ei.subject = $2

            `,
      [identity.issuer, identity.subject],
    );

    return result.rows[0];
  }

  private isIdentityConflict(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505' &&
      'constraint' in error &&
      error.constraint === 'uq_external_identity'
    );
  }
}

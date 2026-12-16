import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';

export interface Organization {
  id: string;
  name: string;
  createdAt: Date;
  role: 'owner';
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly database: DatabaseService) {}

  async create(userId: string, name: string): Promise<Organization> {
    return this.database.transaction(async (client) => {
      const result = await client.query<Omit<Organization, 'role'>>(
        `INSERT INTO commerce.organizations (name)
         VALUES ($1)
         RETURNING id, name, created_at AS "createdAt"`,
        [name],
      );
      const organization = result.rows[0];
      if (!organization) {
        throw new Error('Failed to create organization');
      }

      await client.query(
        `INSERT INTO commerce.organization_members
           (organization_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [organization.id, userId],
      );

      return { ...organization, role: 'owner' };
    });
  }

  async listForUser(userId: string): Promise<Organization[]> {
    const result = await this.database.query<Organization>(
      `SELECT o.id, o.name, o.created_at AS "createdAt", m.role
       FROM commerce.organization_members m
       JOIN commerce.organizations o ON o.id = m.organization_id
       WHERE m.user_id = $1
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 100`,
      [userId],
    );
    return result.rows;
  }
}

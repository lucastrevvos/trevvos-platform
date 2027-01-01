import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { rejectDeletedUser } from '../../identity/deleted-user.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  hasCommercePermission,
  type CommercePermission,
  type CommerceRole,
} from './commerce-permissions.js';

export interface Organization {
  id: string;
  name: string;
  createdAt: Date;
  role: CommerceRole;
}

export type InvitedRole = Exclude<CommerceRole, 'owner'>;

export interface OrganizationMember {
  userId: string;
  role: CommerceRole;
  createdAt: Date;
}

export interface OrganizationInvitation {
  token: string;
  expiresAt: Date;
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

      return { ...organization, role: 'owner' as const };
    }).catch(rejectDeletedUser);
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

  async get(userId: string, organizationId: string): Promise<Organization> {
    return this.database.transaction(async (client) => {
      const role = await this.authorize(
        client, userId, organizationId, 'organization:read',
      );
      const result = await client.query<Omit<Organization, 'role'>>(
        `SELECT id, name, created_at AS "createdAt"
         FROM commerce.organizations WHERE id = $1`,
        [organizationId],
      );
      const organization = result.rows[0];
      if (!organization) throw new NotFoundException();
      return { ...organization, role };
    });
  }

  async listMembers(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationMember[]> {
    return this.database.transaction(async (client) => {
      await this.authorize(client, userId, organizationId, 'members:read');
      const result = await client.query<OrganizationMember>(
        `SELECT user_id AS "userId", role, created_at AS "createdAt"
         FROM commerce.organization_members
         WHERE organization_id = $1
         ORDER BY created_at, user_id LIMIT 100`,
        [organizationId],
      );
      return result.rows;
    });
  }

  async invite(
    userId: string,
    organizationId: string,
    role: InvitedRole,
  ): Promise<OrganizationInvitation> {
    return this.database.transaction(async (client) => {
      await this.authorize(client, userId, organizationId, 'members:manage');
      const token = randomBytes(32).toString('hex');
      const result = await client.query<{ expiresAt: Date }>(
        `INSERT INTO commerce.organization_invitations
           (organization_id, token_hash, role, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')
         RETURNING expires_at AS "expiresAt"`,
        [organizationId, this.hash(token), role],
      );
      const invitation = result.rows[0];
      if (!invitation) throw new Error('Failed to create invitation');
      return { token, expiresAt: invitation.expiresAt };
    });
  }

  async accept(userId: string, token: string): Promise<Organization> {
    return this.database.transaction(async (client) => {
      const result = await client.query<{
        id: string;
        organizationId: string;
        role: InvitedRole;
      }>(
        `SELECT id, organization_id AS "organizationId", role
         FROM commerce.organization_invitations
         WHERE token_hash = $1 AND consumed_at IS NULL
           AND expires_at > clock_timestamp()
         FOR UPDATE`,
        [this.hash(token)],
      );
      const invitation = result.rows[0];
      if (!invitation) throw new NotFoundException('Invitation unavailable');

      const membership = await client.query(
        `INSERT INTO commerce.organization_members
           (organization_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (organization_id, user_id) DO NOTHING`,
        [invitation.organizationId, userId, invitation.role],
      );
      if (membership.rowCount !== 1) {
        throw new ConflictException('Already an organization member');
      }

      const consumed = await client.query(
        `UPDATE commerce.organization_invitations
         SET consumed_at = clock_timestamp()
         WHERE id = $1 AND consumed_at IS NULL
           AND expires_at > clock_timestamp()`,
        [invitation.id],
      );
      if (consumed.rowCount !== 1) {
        throw new NotFoundException('Invitation unavailable');
      }
      const organization = await client.query<Omit<Organization, 'role'>>(
        `SELECT id, name, created_at AS "createdAt"
         FROM commerce.organizations WHERE id = $1`,
        [invitation.organizationId],
      );
      const row = organization.rows[0];
      if (!row) throw new NotFoundException();
      return { ...row, role: invitation.role };
    }).catch(rejectDeletedUser);
  }

  async removeMember(
    userId: string,
    organizationId: string,
    targetUserId: string,
  ): Promise<void> {
    await this.database.transaction(async (client) => {
      await this.authorize(client, userId, organizationId, 'members:manage');
      const result = await client.query(
        `DELETE FROM commerce.organization_members
         WHERE organization_id = $1 AND user_id = $2 AND role <> 'owner'`,
        [organizationId, targetUserId],
      );
      if (result.rowCount !== 1) throw new NotFoundException();
    });
  }

  /** The previous owner stays as admin, so the organization always has exactly one owner. */
  async transferOwnership(
    userId: string,
    organizationId: string,
    targetUserId: string,
  ): Promise<void> {
    await this.database.transaction(async (client) => {
      const members = await client.query<{ userId: string; role: CommerceRole }>(
        `SELECT user_id AS "userId", role FROM commerce.organization_members
         WHERE organization_id = $1 AND user_id IN ($2, $3)
         ORDER BY user_id FOR UPDATE`,
        [organizationId, userId, targetUserId],
      );
      const current = members.rows.find((member) => member.userId === userId);
      const target = members.rows.find((member) => member.userId === targetUserId);
      if (!current) throw new NotFoundException();
      if (current.role !== 'owner') throw new ForbiddenException();
      if (!target) throw new NotFoundException();
      if (target === current) throw new ConflictException('Already the owner');
      await client.query(
        `UPDATE commerce.organization_members
         SET role = CASE WHEN user_id = $3 THEN 'owner' ELSE 'admin' END
         WHERE organization_id = $1 AND user_id IN ($2, $3)`,
        [organizationId, userId, targetUserId],
      );
    });
  }

  async authorize(
    client: PoolClient,
    userId: string,
    organizationId: string,
    permission: CommercePermission,
  ): Promise<CommerceRole> {
    const result = await client.query<{ role: CommerceRole }>(
      `SELECT role FROM commerce.organization_members
       WHERE organization_id = $1 AND user_id = $2 FOR SHARE`,
      [organizationId, userId],
    );
    const role = result.rows[0]?.role;
    if (!role) throw new NotFoundException();
    if (!hasCommercePermission(role, permission)) {
      throw new ForbiddenException();
    }
    return role;
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}

import {
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import type {
  InventoryBalance,
  InventoryMovement,
  MovementInput,
} from './inventory.types.js';

const movementColumns = `id, variant_id AS "variantId", event_id AS "eventId",
  direction, quantity, balance_after AS "balanceAfter",
  actor_user_id AS "actorUserId", created_at AS "createdAt"`;

@Injectable()
export class InventoryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly catalog: CatalogService,
    private readonly organizations: OrganizationsService,
  ) {}

  async getBalance(
    userId: string,
    organizationId: string,
    variantId: string,
  ): Promise<InventoryBalance> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'inventory:read');
      await this.catalog.requireVariant(client, organizationId, variantId);
      const result = await client.query<{ quantity: number }>(
        `SELECT quantity FROM commerce.inventory_balances
         WHERE organization_id = $1 AND variant_id = $2`,
        [organizationId, variantId],
      );
      return { variantId, quantity: result.rows[0]?.quantity ?? 0 };
    });
  }

  async listMovements(
    userId: string,
    organizationId: string,
    variantId: string,
  ): Promise<InventoryMovement[]> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'inventory:read');
      await this.catalog.requireVariant(client, organizationId, variantId);
      const result = await client.query<InventoryMovement>(
        `SELECT ${movementColumns} FROM commerce.inventory_movements
         WHERE organization_id = $1 AND variant_id = $2
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [organizationId, variantId],
      );
      return result.rows;
    });
  }

  async record(
    userId: string,
    organizationId: string,
    variantId: string,
    input: MovementInput,
  ): Promise<InventoryMovement> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'inventory:write');
      await this.catalog.requireVariant(client, organizationId, variantId);

      // Concurrent first movements converge on the same balance row.
      await client.query(
        `INSERT INTO commerce.inventory_balances (organization_id, variant_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [organizationId, variantId],
      );
      const locked = await client.query<{ quantity: number }>(
        `SELECT quantity FROM commerce.inventory_balances
         WHERE organization_id = $1 AND variant_id = $2 FOR UPDATE`,
        [organizationId, variantId],
      );
      const balance = locked.rows[0];
      if (!balance) throw new Error('Inventory balance missing');

      const existing = await client.query<InventoryMovement>(
        `SELECT ${movementColumns} FROM commerce.inventory_movements
         WHERE organization_id = $1 AND variant_id = $2 AND event_id = $3`,
        [organizationId, variantId, input.eventId],
      );
      const previous = existing.rows[0];
      if (previous) {
        if (
          previous.actorUserId !== userId ||
          previous.direction !== input.direction ||
          previous.quantity !== input.quantity
        ) {
          throw new ConflictException('Movement event already used');
        }
        return previous;
      }

      const next = balance.quantity + (input.direction === 'in' ? input.quantity : -input.quantity);
      if (next < 0) throw new ConflictException('Insufficient stock');
      if (next > 2147483647) throw new ConflictException('Stock capacity exceeded');

      await client.query(
        `UPDATE commerce.inventory_balances SET quantity = $3
         WHERE organization_id = $1 AND variant_id = $2`,
        [organizationId, variantId, next],
      );
      const result = await client.query<InventoryMovement>(
        `INSERT INTO commerce.inventory_movements
           (organization_id, variant_id, event_id, actor_user_id, direction, quantity, balance_after)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${movementColumns}`,
        [organizationId, variantId, input.eventId, userId, input.direction, input.quantity, next],
      );
      const movement = result.rows[0];
      if (!movement) throw new Error('Failed to record movement');
      return movement;
    });
  }
}

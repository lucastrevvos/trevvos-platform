import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../database/database.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import type {
  Product,
  ProductDetail,
  ProductVariant,
  VariantInput,
} from './catalog.types.js';

const variantColumns =
  'id, product_id AS "productId", sku, name, price_cents AS "priceCents", currency, created_at AS "createdAt"';

@Injectable()
export class CatalogService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationsService,
  ) {}

  async create(
    userId: string,
    organizationId: string,
    name: string,
    variant: VariantInput,
  ): Promise<ProductDetail> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'catalog:write');
      const result = await client.query<Product>(
        `INSERT INTO commerce.products (organization_id, name)
         VALUES ($1, $2) RETURNING id, name, created_at AS "createdAt"`,
        [organizationId, name],
      );
      const product = result.rows[0];
      if (!product) throw new Error('Failed to create product');
      const initial = await this.insertVariant(client, organizationId, product.id, variant);
      return { ...product, variants: [initial] };
    });
  }

  async list(userId: string, organizationId: string): Promise<Product[]> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'catalog:read');
      const result = await client.query<Product>(
        `SELECT id, name, created_at AS "createdAt" FROM commerce.products
         WHERE organization_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`,
        [organizationId],
      );
      return result.rows;
    });
  }

  async get(
    userId: string,
    organizationId: string,
    productId: string,
  ): Promise<ProductDetail> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'catalog:read');
      const product = await this.findProduct(client, organizationId, productId);
      const result = await client.query<ProductVariant>(
        `SELECT ${variantColumns} FROM commerce.product_variants
         WHERE organization_id = $1 AND product_id = $2
         ORDER BY created_at, id LIMIT 100`,
        [organizationId, productId],
      );
      return { ...product, variants: result.rows };
    });
  }

  async addVariant(
    userId: string,
    organizationId: string,
    productId: string,
    variant: VariantInput,
  ): Promise<ProductVariant> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'catalog:write');
      await this.findProduct(client, organizationId, productId);
      return this.insertVariant(client, organizationId, productId, variant);
    });
  }

  async updatePrice(
    userId: string,
    organizationId: string,
    productId: string,
    variantId: string,
    priceCents: number,
  ): Promise<ProductVariant> {
    return this.database.transaction(async (client) => {
      await this.organizations.authorize(client, userId, organizationId, 'catalog:write');
      const result = await client.query<ProductVariant>(
        `UPDATE commerce.product_variants SET price_cents = $4
         WHERE organization_id = $1 AND product_id = $2 AND id = $3
         RETURNING ${variantColumns}`,
        [organizationId, productId, variantId, priceCents],
      );
      const variant = result.rows[0];
      if (!variant) throw new NotFoundException();
      return variant;
    });
  }

  async requireVariant(
    client: PoolClient,
    organizationId: string,
    variantId: string,
  ): Promise<void> {
    const result = await client.query(
      `SELECT id FROM commerce.product_variants
       WHERE organization_id = $1 AND id = $2`,
      [organizationId, variantId],
    );
    if (result.rowCount !== 1) throw new NotFoundException();
  }

  private async findProduct(
    client: PoolClient,
    organizationId: string,
    productId: string,
  ): Promise<Product> {
    const result = await client.query<Product>(
      `SELECT id, name, created_at AS "createdAt" FROM commerce.products
       WHERE organization_id = $1 AND id = $2`,
      [organizationId, productId],
    );
    const product = result.rows[0];
    if (!product) throw new NotFoundException();
    return product;
  }

  private async insertVariant(
    client: PoolClient,
    organizationId: string,
    productId: string,
    variant: VariantInput,
  ): Promise<ProductVariant> {
    const result = await client.query<ProductVariant>(
      `INSERT INTO commerce.product_variants
         (organization_id, product_id, sku, name, price_cents)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ON CONSTRAINT uq_commerce_variant_tenant_sku DO NOTHING
       RETURNING ${variantColumns}`,
      [organizationId, productId, variant.sku, variant.name, variant.priceCents],
    );
    const created = result.rows[0];
    if (!created) throw new ConflictException('SKU already exists in organization');
    return created;
  }
}

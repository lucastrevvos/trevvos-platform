import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateProductDto, normalizeSku, VariantDto } from './catalog.dto.js';

describe('Catalog input', () => {
  it('normalizes ASCII SKU case and whitespace', () => {
    expect(normalizeSku('  cam-pt.m_01  ')).toBe('CAM-PT.M_01');
  });

  it.each(['', 'A B', 'ß', 'A/1', 'X'.repeat(65), 123])(
    'rejects invalid SKU %s',
    (sku) => {
      const input = plainToInstance(VariantDto, { sku, name: 'M', priceCents: 10 });
      expect(validateSync(input).some((error) => error.property === 'sku')).toBe(true);
    },
  );

  it.each([-1, 1.5, '100', 2147483648, null])(
    'rejects invalid integer price %s',
    (priceCents) => {
      const input = plainToInstance(VariantDto, { sku: 'A', name: 'M', priceCents });
      expect(validateSync(input).some((error) => error.property === 'priceCents')).toBe(true);
    },
  );

  it('requires an initial variant', () => {
    expect(validateSync(plainToInstance(CreateProductDto, { name: 'Shirt' })))
      .not.toHaveLength(0);
  });
});

import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateMovementDto } from './inventory.dto.js';

describe('Inventory input', () => {
  const valid = { eventId: randomUUID(), direction: 'in', quantity: 1 };

  it('accepts positive integer quantities and valid event IDs', () => {
    expect(validateSync(plainToInstance(CreateMovementDto, valid))).toEqual([]);
  });

  it.each([0, -1, 1.5, '10', 2147483648, null])(
    'rejects invalid quantity %s',
    (quantity) => {
      const dto = plainToInstance(CreateMovementDto, { ...valid, quantity });
      expect(validateSync(dto).some((error) => error.property === 'quantity')).toBe(true);
    },
  );

  it('rejects invalid directions and event IDs', () => {
    const dto = plainToInstance(CreateMovementDto, { ...valid, direction: 'set', eventId: 'bad' });
    expect(validateSync(dto).map((error) => error.property)).toEqual(
      expect.arrayContaining(['direction', 'eventId']),
    );
  });
});

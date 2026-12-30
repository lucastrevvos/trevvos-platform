import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { parseSync } from './records.input.js';

const row = {
  key: 'a'.repeat(64),
  kind: 'RIDE',
  source: 'MANUAL_ENTRY',
  platform: 'UBER',
  atMs: 1234,
  cents: 2799,
};
const batch = {
  stream: randomUUID(),
  version: 1,
  action: 'batch',
  seq: 1,
  changes: [row],
};
describe('private driver record input', () => {
  it('accepts a typed ride', () => expect(parseSync(batch)).toEqual(batch));
  it.each([
    { driverId: randomUUID() },
    { seq: 0 },
    { version: 2 },
    { action: 'enable' },
    { changes: [] },
    { changes: [row, row] },
    { changes: Array(51).fill(row) },
    { changes: [{ ...row, notes: 'private' }] },
    { changes: [{ ...row, platform: 'free text' }] },
    { changes: [{ ...row, cents: 5.01 }] },
    { changes: [{ ...row, kind: 'DELETE' }] },
    { changes: [{ ...row, kind: 'FUEL' }] },
  ])('rejects invalid payload %#', (overrides) => {
    expect(() => parseSync({ ...batch, ...overrides })).toThrow();
  });
});

describe('record choices', () => {
  const policy = {
    action: 'policy',
    stream: randomUUID(),
    version: 1,
    control: 1,
    paused: false,
    marketVersion: 0,
  };
  it('requires a separate version for market participation', () => {
    expect(parseSync(policy)).toEqual(policy);
    expect(parseSync({ ...policy, marketVersion: 1 })).toEqual({
      ...policy,
      marketVersion: 1,
    });
  });
  it.each([
    { control: 0 },
    { paused: 1 },
    { marketVersion: true },
    { marketVersion: 2 },
    { action: 'enable' },
    { action: 'erase' },
    { driverId: randomUUID() },
  ])('rejects ambiguous decisions %#', (fields) => {
    expect(() => parseSync({ ...policy, ...fields })).toThrow();
  });
});

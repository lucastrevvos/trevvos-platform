import { describe, expect, it } from 'vitest';
import { deriveLocalOwnerKey } from './local-owner-key.js';

describe('local history continuity key', () => {
  it('is deterministic, scoped to issuer and subject, and independent of user UUID and email', () => {
    const issuer = 'https://accounts.google.com';
    const key = deriveLocalOwnerKey(issuer, '1234567890');
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(deriveLocalOwnerKey(issuer, '1234567890')).toBe(key);
    expect(deriveLocalOwnerKey(issuer, '1234567891')).not.toBe(key);
    expect(deriveLocalOwnerKey('https://other.example', '1234567890')).not.toBe(key);
  });
});

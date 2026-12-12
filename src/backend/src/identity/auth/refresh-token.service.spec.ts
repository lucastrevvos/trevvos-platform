import { describe, expect, it } from 'vitest';

import { RefreshTokenService } from './refresh-token.service.js';

describe('RefreshTokenService', () => {
  const service = new RefreshTokenService();

  it('should generate an opaque refresh token', () => {
    const token = service.generate();

    expect(token).toMatch(/^[a-f0-9]{64}$/);
  });

  it('should generate different refresh tokens', () => {
    const first = service.generate();
    const second = service.generate();

    expect(first).not.toBe(second);
  });

  it('should generate a deterministic SHA-256 hash', () => {
    const hash = service.hash('abc');

    expect(hash).toBe(
      'ba7816bf8f01cfea414140de5dae2223' + 'b00361a396177a9cb410ff61f20015ad',
    );
  });
});

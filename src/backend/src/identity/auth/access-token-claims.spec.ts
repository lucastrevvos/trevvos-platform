import { randomBytes, randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';

import { describe, expect, it } from 'vitest';

import { AccessTokenService } from './access-token.service.js';

describe('Access Token Claims', () => {
  const jwt = new JwtService({
    secret: randomBytes(32),

    signOptions: {
      algorithm: 'HS256',
      issuer: 'trevvos-identity',
      audience: 'trevvos-api',
      expiresIn: 900,
    },

    verifyOptions: {
      algorithms: ['HS256'],
      issuer: 'trevvos-identity',
      audience: 'trevvos-api',
    },
  });

  const service = new AccessTokenService(jwt);

  it('should accept valid UUID claims', async () => {
    const userId = randomUUID();
    const sessionId = randomUUID();

    const token = await service.issue(userId, sessionId);

    const payload = await service.verify(token);

    expect(payload.sub).toBe(userId);
    expect(payload.sid).toBe(sessionId);
  });

  it('should reject an invalid user identifier', async () => {
    const token = await jwt.signAsync({
      sub: 'invalid-user-id',
      sid: randomUUID(),
    });

    await expect(service.verify(token)).rejects.toThrow();
  });

  it('should reject an invalid session identifier', async () => {
    const token = await jwt.signAsync({
      sub: randomUUID(),
      sid: 'invalid-session-id',
    });

    await expect(service.verify(token)).rejects.toThrow();
  });

  it('should reject a token without a session identifier', async () => {
    const token = await jwt.signAsync({
      sub: randomUUID(),
    });

    await expect(service.verify(token)).rejects.toThrow();
  });

  it('should reject a token without expiration', async () => {
    const signer = new JwtService({
      secret: randomBytes(32),
      signOptions: {
        algorithm: 'HS256',
        issuer: 'trevvos-identity',
        audience: 'trevvos-api',
      },
      verifyOptions: {
        algorithms: ['HS256'],
        issuer: 'trevvos-identity',
        audience: 'trevvos-api',
      },
    });

    const verifier = new AccessTokenService(signer);

    const token = await signer.signAsync({
      sub: randomUUID(),
      sid: randomUUID(),
    });

    await expect(verifier.verify(token)).rejects.toThrow();
  });

  it('should reject a token issued in the future', async () => {
    const now = Math.floor(Date.now() / 1000);

    const token = await jwt.signAsync({
      sub: randomUUID(),
      sid: randomUUID(),
      iat: now + 300,
    });

    await expect(service.verify(token)).rejects.toThrow();
  });
});

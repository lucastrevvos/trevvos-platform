import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID } from 'node:crypto';
import { AccessTokenService } from './access-token.service.js';

describe('AccessTokenService', () => {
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

  it('should issue a signed access token', async () => {
    const userId = randomUUID();
    const sessionId = randomUUID();

    const token = await service.issue(userId, sessionId);

    const payload = await service.verify(token);

    expect(payload.sub).toBe(userId);
    expect(payload.sid).toBe(sessionId);
    expect(payload.iss).toBe('trevvos-identity');
    expect(payload.aud).toBe('trevvos-api');
    expect(payload.exp - payload.iat).toBe(900);
  });

  it('should reject a token with another secret', async () => {
    const foreignJwt = new JwtService({
      secret: randomBytes(32),
    });

    const token = await foreignJwt.signAsync(
      {
        sub: randomUUID(),
        sid: randomUUID(),
      },
      {
        algorithm: 'HS256',
        issuer: 'trevvos-identity',
        audience: 'trevvos-api',
        expiresIn: 900,
      },
    );

    await expect(service.verify(token)).rejects.toThrow('invalid signature');
  });

  it('should reject an expired access token', async () => {
    const token = await jwt.signAsync(
      {
        sub: randomUUID(),
        sid: randomUUID(),
      },
      {
        expiresIn: -60,
      },
    );

    await expect(service.verify(token)).rejects.toThrow('jwt expired');
  });
});

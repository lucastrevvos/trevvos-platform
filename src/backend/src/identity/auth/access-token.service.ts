import { Injectable } from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AccessTokenService {
  constructor(private readonly jwt: JwtService) {}

  async issue(userId: string, sessionId: string): Promise<string> {
    return this.jwt.signAsync({
      sub: userId,
      sid: sessionId,
    });
  }

  async verify(token: string): Promise<AccessTokenPayload> {
    const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);

    const now = Math.floor(Date.now() / 1000);

    if (
      typeof payload.sub !== 'string' ||
      !UUID_PATTERN.test(payload.sub) ||
      typeof payload.sid !== 'string' ||
      !UUID_PATTERN.test(payload.sid) ||
      !Number.isInteger(payload.iat) ||
      !Number.isInteger(payload.exp) ||
      payload.iat > now + 30 ||
      payload.exp <= payload.iat
    ) {
      throw new Error('Invalid access token payload');
    }

    return payload;
  }
}

import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';

import { AccessTokenService } from './auth/access-token.service.js';
import { RefreshTokenService } from './auth/refresh-token.service.js';

import {
  SESSION_REPOSITORY,
  type SessionRepository,
} from './ports/session.repository.js';

import type { TokenPair } from './session.types.js';

@Injectable()
export class SessionService {
  constructor(
    @Inject(SESSION_REPOSITORY)
    private readonly repository: SessionRepository,
    private readonly accessTokenService: AccessTokenService,
    private readonly refreshTokenService: RefreshTokenService,
  ) {}

  async create(userId: string): Promise<TokenPair> {
    const refreshToken = this.refreshTokenService.generate();

    const refreshTokenHash = this.refreshTokenService.hash(refreshToken);

    const session = await this.repository.create(userId, refreshTokenHash);

    const accessToken = await this.accessTokenService.issue(userId, session.id);

    return {
      accessToken,
      refreshToken,
    };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    if (
      typeof refreshToken !== 'string' ||
      !/^[a-f0-9]{64}$/.test(refreshToken)
    ) {
      throw new UnauthorizedException();
    }

    const currentTokenHash = this.refreshTokenService.hash(refreshToken);

    const nextRefreshToken = this.refreshTokenService.generate();

    const nextTokenHash = this.refreshTokenService.hash(nextRefreshToken);

    const result = await this.repository.rotate(
      currentTokenHash,
      nextTokenHash,
    );

    if (result.status !== 'rotated') {
      throw new UnauthorizedException();
    }

    const accessToken = await this.accessTokenService.issue(
      result.session.userId,
      result.session.id,
    );

    return {
      accessToken,
      refreshToken: nextRefreshToken,
    };
  }

  async revoke(userId: string, sessionId: string): Promise<void> {
    await this.repository.revoke(userId, sessionId);
  }
}

import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';

import {
  IDENTITY_REPOSITORY,
  type IdentityRepository,
} from './ports/identity.repository.js';

import { GoogleAuthService } from './auth/google-auth.service.js';
import { AuthChallengeService } from './auth/auth-challenge.service.js';
import { SessionService } from './session.service.js';

import type { ExternalIdentity, User } from './identity.types.js';

import type { TokenPair } from './session.types.js';

@Injectable()
export class IdentityService {
  constructor(
    @Inject(IDENTITY_REPOSITORY)
    private readonly repository: IdentityRepository,

    private readonly googleAuthService: GoogleAuthService,

    private readonly authChallengeService: AuthChallengeService,

    private readonly sessionService: SessionService,
  ) {}

  async provisionVerifiedIdentity(identity: ExternalIdentity): Promise<User> {
    return this.repository.provision(identity);
  }

  async loginWithGoogle(idToken: string): Promise<TokenPair> {
    const identity = await this.googleAuthService
      .verifyIdToken(idToken)
      .catch(() => {
        throw new UnauthorizedException();
      });

    if (!identity.nonce) {
      throw new UnauthorizedException();
    }

    const consumed = await this.authChallengeService.consume(identity.nonce);

    if (!consumed) {
      throw new UnauthorizedException();
    }

    const user = await this.provisionVerifiedIdentity(identity);

    return this.sessionService.create(user.id);
  }

  async getCurrentUser(userId: string): Promise<User> {
    const user = await this.repository.findById(userId);

    if (!user) {
      throw new UnauthorizedException();
    }

    return user;
  }
}

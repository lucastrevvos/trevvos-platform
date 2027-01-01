import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PoolClient } from 'pg';
import { CommerceAccountData } from '../commerce/organizations/commerce-account-data.js';
import { DatabaseService } from '../database/database.service.js';
import { DriverAccountData } from '../drivers/driver-account-data.js';
import { FlowAccountData } from '../flow/flow-account-data.js';
import { AuthChallengeService } from '../identity/auth/auth-challenge.service.js';
import type { AuthenticationContext } from '../identity/auth/authentication.guard.js';
import { GoogleAuthService } from '../identity/auth/google-auth.service.js';
import { IdentityAccountData } from '../identity/identity-account-data.js';
import { OfferAccountData } from '../offers/offer-account-data.js';
import type { DeletionBlocker } from './account-data.js';

@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly google: GoogleAuthService,
    private readonly challenges: AuthChallengeService,
    private readonly identity: IdentityAccountData,
    private readonly flow: FlowAccountData,
    private readonly drivers: DriverAccountData,
    private readonly offers: OfferAccountData,
    private readonly commerce: CommerceAccountData,
  ) {}

  async preview(auth: AuthenticationContext) {
    return this.database.transaction(async (tx) => {
      if (!(await this.identity.isActive(tx, auth)))
        throw new UnauthorizedException();
      return {
        products: {
          flow: await this.flow.hasData(tx, auth.userId),
          kmone: await this.drivers.hasData(tx, auth.userId),
          commerce: await this.commerce.hasData(tx, auth.userId),
        },
        blockers: await this.blockers(tx, auth.userId),
      };
    });
  }

  /** Requires a new Google confirmation: an open session alone cannot erase an account. */
  async delete(auth: AuthenticationContext, idToken: string) {
    const google = await this.google.verifyIdToken(idToken).catch(() => {
      throw new UnauthorizedException();
    });
    if (!google.nonce || !(await this.challenges.consume(google.nonce)))
      throw new UnauthorizedException();

    return this.database.transaction(async (tx) => {
      // Stock movements lock the membership and then the user; keep the same order.
      await this.commerce.lock(tx, auth.userId);
      await this.identity.lock(tx, auth);
      if (!(await this.identity.owns(tx, auth.userId, google)))
        throw new ForbiddenException({
          code: 'ACCOUNT_MISMATCH',
          message: 'Confirm with the Google account of this session',
        });
      const blockers = await this.blockers(tx, auth.userId);
      if (blockers.length)
        throw new ConflictException({
          code: 'ACCOUNT_DELETION_BLOCKED',
          message: 'Account deletion is blocked',
          blockers,
        });
      await this.flow.erase(tx, auth.userId);
      await this.offers.erase(tx, auth.userId);
      await this.drivers.erase(tx, auth.userId);
      await this.commerce.erase(tx, auth.userId);
      const deletedAt = await this.identity.erase(tx, auth.userId);
      return { deletedAt: deletedAt.toISOString() };
    });
  }

  private async blockers(
    tx: PoolClient,
    userId: string,
  ): Promise<DeletionBlocker[]> {
    const blockers: DeletionBlocker[] = [];
    const organizations = await this.commerce.soleOwned(tx, userId);
    if (organizations.length)
      blockers.push({ code: 'COMMERCE_SOLE_OWNER', organizations });
    if (this.config.get<string>('KMONE_ADMIN_USER_ID') === userId)
      blockers.push({ code: 'ADMIN_OPERATOR' });
    return blockers;
  }
}

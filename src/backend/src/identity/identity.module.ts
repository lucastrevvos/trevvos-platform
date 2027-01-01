import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { GoogleAuthService } from './auth/google-auth.service.js';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityService } from './identity.service.js';
import { PostgresIdentityRepository } from './persistence/postgres-identity.repository.js';
import { IDENTITY_REPOSITORY } from './ports/identity.repository.js';
import { JwtModule } from '@nestjs/jwt';
import { AccessTokenService } from './auth/access-token.service.js';
import { AuthenticationGuard } from './auth/authentication.guard.js';
import { SESSION_REPOSITORY } from './ports/session.repository.js';
import { PostgresSessionRepository } from './persistence/postgres-session.repository.js';
import { RefreshTokenService } from './auth/refresh-token.service.js';
import { SessionService } from './session.service.js';
import { IdentityAccountData } from './identity-account-data.js';
import { AuthChallengeService } from './auth/auth-challenge.service.js';
import { IdentityController } from './identity.controller.js';
import { ThrottlerModule } from '@nestjs/throttler';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 10,
      },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.getOrThrow<string>('JWT_ACCESS_SECRET');

        if (!/^[a-fA-F0-9]{64}$/.test(secret)) {
          throw new Error('Invalid JWT_ACCESS_SECRET configuration');
        }

        return {
          secret: Buffer.from(secret, 'hex'),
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
        };
      },
    }),
  ],
  controllers: [IdentityController],
  providers: [
    GoogleAuthService,
    IdentityService,
    AccessTokenService,
    AuthenticationGuard,
    RefreshTokenService,
    SessionService,
    AuthChallengeService,
    IdentityAccountData,
    {
      provide: IDENTITY_REPOSITORY,
      useClass: PostgresIdentityRepository,
    },
    {
      provide: SESSION_REPOSITORY,
      useClass: PostgresSessionRepository,
    },
  ],
  exports: [
    AuthenticationGuard,
    AccessTokenService,
    IdentityService,
    GoogleAuthService,
    AuthChallengeService,
    IdentityAccountData,
  ],
})
export class IdentityModule {}

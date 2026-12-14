import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';

import { IdentityService } from './identity.service.js';
import { SessionService } from './session.service.js';

import { AuthChallengeService } from './auth/auth-challenge.service.js';

import {
  AuthenticationGuard,
  type AuthenticatedRequest,
  type AuthenticationContext,
} from './auth/authentication.guard.js';

import { GoogleLoginDto } from './dto/google-login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';

import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

@Controller('identity')
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class IdentityController {
  constructor(
    private readonly identityService: IdentityService,
    private readonly sessionService: SessionService,
    private readonly challengeService: AuthChallengeService,
  ) {}

  @Post('auth/challenge')
  @UseGuards(ThrottlerGuard)
  @Header('Cache-Control', 'no-store')
  async challenge() {
    const nonce = await this.challengeService.issue();

    return { nonce };
  }

  @Post('auth/google')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async loginWithGoogle(@Body() dto: GoogleLoginDto) {
    return this.identityService.loginWithGoogle(dto.idToken);
  }

  @Post('auth/refresh')
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: {
      limit: 30,
      ttl: 60_000,
    },
  })
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.sessionService.refresh(dto.refreshToken);
  }

  @Post('auth/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AuthenticationGuard)
  async logout(@Req() request: AuthenticatedRequest): Promise<void> {
    const auth = this.getAuthentication(request);

    await this.sessionService.revoke(auth.userId, auth.sessionId);
  }

  @Get('me')
  @UseGuards(AuthenticationGuard)
  @Header('Cache-Control', 'no-store')
  async me(@Req() request: AuthenticatedRequest) {
    const auth = this.getAuthentication(request);

    return this.identityService.getCurrentUser(auth.userId);
  }

  private getAuthentication(
    request: AuthenticatedRequest,
  ): AuthenticationContext {
    if (!request.auth) {
      throw new UnauthorizedException();
    }

    return request.auth;
  }
}

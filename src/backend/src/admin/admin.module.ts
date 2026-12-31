import { timingSafeEqual } from 'node:crypto';
import {
  Module,
  Headers,
  ForbiddenException,
  Controller,
  Body,
  Post,
  Req,
  UseGuards,
  Header,
  HttpCode,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityService } from '../identity/identity.service.js';
import { IdentityModule } from '../identity/identity.module.js';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../identity/auth/authentication.guard.js';
import { AdminService } from './admin.service.js';
@Controller('admin/kmone')
@UseGuards(ThrottlerGuard)
class AdminController {
  constructor(
    private readonly service: AdminService,
    private readonly config: ConfigService,
    private readonly identity: IdentityService,
  ) {}
  @UseGuards(AuthenticationGuard)
  @Post('query')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  query(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-trevvos-admin') key?: string,
  ) {
    if (!request.auth) throw new UnauthorizedException();
    this.requirePanel(key);
    return this.service.execute(request.auth, body);
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async login(@Body() body: unknown, @Headers('x-trevvos-admin') key?: string) {
    this.requirePanel(key);
    const audience = this.config.get<string>('KMONE_ADMIN_GOOGLE_CLIENT_ID');
    const email = this.config
      .get<string>('KMONE_ADMIN_GOOGLE_EMAIL')
      ?.trim()
      .toLowerCase();
    const userId = this.config.get<string>('KMONE_ADMIN_USER_ID');
    const enabled = this.config.get('KMONE_ADMIN_ENABLED') === 'true';
    const enroll = this.config.get('KMONE_ADMIN_ENROLL') === 'true';
    if (
      !audience ||
      !/^[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(audience) ||
      audience === this.config.get('GOOGLE_CLIENT_ID') ||
      !email ||
      !/^[a-z0-9.]+@gmail\.com$/.test(email) ||
      !((enabled && userId && !enroll) || (!enabled && !userId && enroll))
    )
      throw new ForbiddenException();
    const token = (body as { idToken?: unknown } | null)?.idToken;
    if (typeof token !== 'string' || !token || token.length > 16384)
      throw new UnauthorizedException();
    return this.identity.loginOperator(token, audience, email, userId);
  }

  private requirePanel(key?: string) {
    const expected = this.config.get<string>('KMONE_ADMIN_BFF_SECRET');
    if (
      !expected ||
      !/^[a-f0-9]{64}$/.test(expected) ||
      typeof key !== 'string' ||
      !/^[a-f0-9]{64}$/.test(key) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(key))
    )
      throw new ForbiddenException();
  }
}
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    IdentityModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 90 }]),
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}

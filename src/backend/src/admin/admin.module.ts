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
import { IdentityModule } from '../identity/identity.module.js';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../identity/auth/authentication.guard.js';
import { AdminService } from './admin.service.js';
@Controller('admin/kmone')
@UseGuards(ThrottlerGuard, AuthenticationGuard)
class AdminController {
  constructor(
    private readonly service: AdminService,
    private readonly config: ConfigService,
  ) {}
  @Post('query')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  query(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('x-trevvos-admin') key?: string,
  ) {
    if (!request.auth) throw new UnauthorizedException();
    const expected = this.config.get<string>('KMONE_ADMIN_BFF_SECRET');
    if (
      !expected ||
      !/^[a-f0-9]{64}$/.test(expected) ||
      typeof key !== 'string' ||
      !/^[a-f0-9]{64}$/.test(key) ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(key))
    )
      throw new ForbiddenException();
    return this.service.execute(request.auth, body);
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

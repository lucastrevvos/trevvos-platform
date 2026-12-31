import {
  Module,
  Controller,
  Body,
  Post,
  Req,
  UseGuards,
  Header,
  HttpCode,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
  constructor(private readonly service: AdminService) {}
  @Post('query')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  query(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    if (!request.auth) throw new UnauthorizedException();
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

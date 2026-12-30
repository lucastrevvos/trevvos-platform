import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../identity/auth/authentication.guard.js';
import { RecordsService } from './records.service.js';

@Controller('drivers/me/records')
@UseGuards(ThrottlerGuard, AuthenticationGuard)
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Post('sync')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  sync(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    if (!request.auth) throw new UnauthorizedException();
    return this.records.sync(request.auth, body);
  }
}

import {
  Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, Req,
  UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { AuthenticationGuard, type AuthenticatedRequest } from '../../identity/auth/authentication.guard.js';
import { MercadoLivreService } from './mercado-livre.service.js';
import { callbackPath } from './mercado-livre.js';

const channel = 'commerce/organizations/:organizationId/channels/mercadolivre';

@Controller()
export class MercadoLivreController {
  constructor(private readonly service: MercadoLivreService) {}

  @Get(channel + '/status')
  @UseGuards(AuthenticationGuard)
  @Header('Cache-Control', 'no-store')
  status(@Req() req: AuthenticatedRequest, @Param('organizationId', ParseUUIDPipe) org: string) {
    if (!req.auth) throw new UnauthorizedException();
    return this.service.status(org, req.auth);
  }

  @Post(channel + '/authorize')
  @UseGuards(AuthenticationGuard)
  @Header('Cache-Control', 'no-store')
  start(@Req() req: AuthenticatedRequest, @Param('organizationId', ParseUUIDPipe) org: string) {
    if (!req.auth) throw new UnauthorizedException();
    return this.service.start(org, req.auth);
  }

  @Get(callbackPath)
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @Header('X-Content-Type-Options', 'nosniff')
  callback(@Query('state') state: unknown, @Query('code') code: unknown, @Query('error') error: unknown) {
    return this.service.callback(state, code, error);
  }

  @Post(channel + '/complete')
  @HttpCode(200)
  @UseGuards(AuthenticationGuard)
  @Header('Cache-Control', 'no-store')
  complete(@Req() req: AuthenticatedRequest, @Param('organizationId', ParseUUIDPipe) org: string,
    @Body('receipt') receipt: unknown) {
    if (!req.auth) throw new UnauthorizedException();
    return this.service.complete(org, req.auth, receipt);
  }
}

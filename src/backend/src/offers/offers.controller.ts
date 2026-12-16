import {
  Body,
  Controller,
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
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthenticationGuard, type AuthenticatedRequest } from '../identity/auth/authentication.guard.js';
import { OfferDto } from './offer.dto.js';
import { OffersService } from './offers.service.js';

@Controller('offers')
@UseGuards(ThrottlerGuard, AuthenticationGuard)
@UsePipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  validationError: { target: false, value: false },
}))
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Post()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async record(@Req() request: AuthenticatedRequest, @Body() offer: OfferDto) {
    if (!request.auth) throw new UnauthorizedException();
    return this.offers.record(request.auth, offer);
  }
}

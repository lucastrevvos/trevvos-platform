import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';

import { DriversService } from './drivers.service.js';

import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../identity/auth/authentication.guard.js';

import { DATA_SHARING_DISCLOSURE_VERSION } from './data-sharing.config.js';

import { DataSharingDto } from './dto/data-sharing.dto.js';
import { WorkCityDto } from './dto/work-city.dto.js';

@Controller('drivers')
@UseGuards(AuthenticationGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class DriversController {
  constructor(private readonly driversService: DriversService) {}

  @Post('register')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async register(@Req() request: AuthenticatedRequest) {
    const userId = this.getUserId(request);

    return this.driversService.register(userId);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@Req() request: AuthenticatedRequest) {
    const userId = this.getUserId(request);

    const driver = await this.driversService.findByUserId(userId);

    if (!driver) {
      throw new NotFoundException('Driver not registered');
    }

    const dataSharing =
      await this.driversService.getDataSharingAuthorization(userId);

    if (!dataSharing) {
      throw new NotFoundException('Driver not registered');
    }

    return {
      ...driver,
      dataSharing,
      currentDisclosureVersion: DATA_SHARING_DISCLOSURE_VERSION,
    };
  }

  @Put('me/work-city')
  @Header('Cache-Control', 'no-store')
  async updateWorkCity(
    @Req() request: AuthenticatedRequest,
    @Body() dto: WorkCityDto,
  ) {
    if (!request.auth) throw new UnauthorizedException();
    return this.driversService.setWorkCity(
      request.auth.userId,
      request.auth.sessionId,
      dto.workCityIbgeCode,
    );
  }

  @Put('me/data-sharing')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateDataSharing(
    @Req() request: AuthenticatedRequest,
    @Body() dto: DataSharingDto,
  ): Promise<void> {
    const userId = this.getUserId(request);

    if (dto.authorized) {
      if (dto.disclosureVersion === undefined) {
        throw new BadRequestException('Disclosure version is required');
      }

      await this.driversService.authorizeDataSharing(
        userId,
        dto.disclosureVersion,
      );

      return;
    }

    await this.driversService.revokeDataSharing(userId);
  }

  private getUserId(request: AuthenticatedRequest): string {
    if (!request.auth) {
      throw new UnauthorizedException();
    }

    return request.auth.userId;
  }
}

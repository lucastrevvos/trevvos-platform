import {
  Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe,
  Post, Req, UnauthorizedException, UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../../identity/auth/authentication.guard.js';
import { CreateMovementDto } from './inventory.dto.js';
import { InventoryService } from './inventory.service.js';
import type { InventoryBalance, InventoryMovement } from './inventory.types.js';

@Controller('commerce/organizations/:organizationId/inventory/:variantId')
@UseGuards(AuthenticationGuard)
@UsePipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  validationError: { target: false, value: false },
}))
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getBalance(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<InventoryBalance> {
    return this.inventory.getBalance(this.userId(request), organizationId, variantId);
  }

  @Get('movements')
  @Header('Cache-Control', 'no-store')
  listMovements(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<InventoryMovement[]> {
    return this.inventory.listMovements(this.userId(request), organizationId, variantId);
  }

  @Post('movements')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  record(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: CreateMovementDto,
  ): Promise<InventoryMovement> {
    return this.inventory.record(this.userId(request), organizationId, variantId, dto);
  }

  private userId(request: AuthenticatedRequest): string {
    if (!request.auth) throw new UnauthorizedException();
    return request.auth.userId;
  }
}

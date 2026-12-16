import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../../identity/auth/authentication.guard.js';
import { CreateProductDto, UpdatePriceDto, VariantDto } from './catalog.dto.js';
import { CatalogService } from './catalog.service.js';
import type { Product, ProductDetail, ProductVariant } from './catalog.types.js';

@Controller('commerce/organizations/:organizationId/products')
@UseGuards(AuthenticationGuard)
@UsePipes(new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  validationError: { target: false, value: false },
}))
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: CreateProductDto,
  ): Promise<ProductDetail> {
    return this.catalog.create(this.userId(request), organizationId, dto.name, dto.variant);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<Product[]> {
    return this.catalog.list(this.userId(request), organizationId);
  }

  @Get(':productId')
  @Header('Cache-Control', 'no-store')
  get(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
  ): Promise<ProductDetail> {
    return this.catalog.get(this.userId(request), organizationId, productId);
  }

  @Post(':productId/variants')
  @Header('Cache-Control', 'no-store')
  addVariant(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: VariantDto,
  ): Promise<ProductVariant> {
    return this.catalog.addVariant(this.userId(request), organizationId, productId, dto);
  }

  @Patch(':productId/variants/:variantId/price')
  @Header('Cache-Control', 'no-store')
  updatePrice(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdatePriceDto,
  ): Promise<ProductVariant> {
    return this.catalog.updatePrice(
      this.userId(request), organizationId, productId, variantId, dto.priceCents,
    );
  }

  private userId(request: AuthenticatedRequest): string {
    if (!request.auth) throw new UnauthorizedException();
    return request.auth.userId;
  }
}

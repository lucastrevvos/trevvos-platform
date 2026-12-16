import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../../identity/auth/authentication.guard.js';
import {
  OrganizationsService,
  type Organization,
} from './organizations.service.js';

class CreateOrganizationDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 120)
  name: string;
}

@Controller('commerce/organizations')
@UseGuards(AuthenticationGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }),
)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateOrganizationDto,
  ): Promise<Organization> {
    return this.organizations.create(this.userId(request), dto.name);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest): Promise<Organization[]> {
    return this.organizations.listForUser(this.userId(request));
  }

  private userId(request: AuthenticatedRequest): string {
    if (!request.auth) {
      throw new UnauthorizedException();
    }
    return request.auth.userId;
  }
}

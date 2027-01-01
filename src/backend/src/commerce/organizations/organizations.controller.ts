import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsString, IsUUID, Length, Matches } from 'class-validator';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../../identity/auth/authentication.guard.js';
import {
  OrganizationsService,
  type InvitedRole,
  type Organization,
  type OrganizationInvitation,
  type OrganizationMember,
} from './organizations.service.js';

class CreateOrganizationDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 120)
  name: string;
}

class CreateInvitationDto {
  @IsIn(['admin', 'member'])
  role: InvitedRole;
}

class TransferOwnershipDto {
  @IsUUID()
  userId: string;
}

class AcceptInvitationDto {
  @IsString()
  @Matches(/^[0-9a-f]{64}$/)
  token: string;
}

@Controller('commerce')
@UseGuards(AuthenticationGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    validationError: { target: false, value: false },
  }),
)
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post('organizations')
  @Header('Cache-Control', 'no-store')
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateOrganizationDto,
  ): Promise<Organization> {
    return this.organizations.create(this.userId(request), dto.name);
  }

  @Get('organizations')
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest): Promise<Organization[]> {
    return this.organizations.listForUser(this.userId(request));
  }

  @Get('organizations/:organizationId')
  @Header('Cache-Control', 'no-store')
  get(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<Organization> {
    return this.organizations.get(this.userId(request), organizationId);
  }

  @Get('organizations/:organizationId/members')
  @Header('Cache-Control', 'no-store')
  listMembers(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<OrganizationMember[]> {
    return this.organizations.listMembers(this.userId(request), organizationId);
  }

  @Post('organizations/:organizationId/invitations')
  @Header('Cache-Control', 'no-store')
  invite(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: CreateInvitationDto,
  ): Promise<OrganizationInvitation> {
    return this.organizations.invite(this.userId(request), organizationId, dto.role);
  }

  @Post('organizations/:organizationId/ownership')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  transferOwnership(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: TransferOwnershipDto,
  ): Promise<void> {
    return this.organizations.transferOwnership(
      this.userId(request), organizationId, dto.userId,
    );
  }

  @Post('invitations/accept')
  @Header('Cache-Control', 'no-store')
  accept(
    @Req() request: AuthenticatedRequest,
    @Body() dto: AcceptInvitationDto,
  ): Promise<Organization> {
    return this.organizations.accept(this.userId(request), dto.token);
  }

  @Delete('organizations/:organizationId/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('userId', ParseUUIDPipe) targetUserId: string,
  ): Promise<void> {
    return this.organizations.removeMember(
      this.userId(request), organizationId, targetUserId,
    );
  }

  private userId(request: AuthenticatedRequest): string {
    if (!request.auth) {
      throw new UnauthorizedException();
    }
    return request.auth.userId;
  }
}

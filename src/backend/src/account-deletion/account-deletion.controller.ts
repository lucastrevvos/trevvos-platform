import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../identity/auth/authentication.guard.js';
import { AccountDeletionService } from './account-deletion.service.js';

export class DeleteAccountDto {
  @IsIn(['DELETE_TREVVOS_ACCOUNT']) confirmation!: 'DELETE_TREVVOS_ACCOUNT';
  @IsString() @MinLength(1) @MaxLength(16384) idToken!: string;
}

@Controller('identity/account')
@UseGuards(ThrottlerGuard, AuthenticationGuard)
@UsePipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    validationError: { target: false, value: false },
  }),
)
export class AccountDeletionController {
  constructor(private readonly deletion: AccountDeletionService) {}

  @Get('deletion-preview')
  @Header('Cache-Control', 'no-store')
  preview(@Req() request: AuthenticatedRequest) {
    if (!request.auth) throw new UnauthorizedException();
    return this.deletion.preview(request.auth);
  }

  @Post('delete')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  delete(@Req() request: AuthenticatedRequest, @Body() dto: DeleteAccountDto) {
    if (!request.auth) throw new UnauthorizedException();
    return this.deletion.delete(request.auth, dto.idToken);
  }
}

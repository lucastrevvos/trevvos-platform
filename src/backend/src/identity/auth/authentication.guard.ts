import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AccessTokenService } from './access-token.service.js';

export interface AuthenticationContext {
  userId: string;
  sessionId: string;
}

export interface AuthenticatedRequest {
  headers: {
    authorization?: string;
  };

  auth?: AuthenticationContext;
}

@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(private readonly accessTokenService: AccessTokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const authorization = request.headers.authorization;

    const match = authorization?.match(/^Bearer ([^\s]+)$/i);

    const token = match?.[1];

    if (!token) {
      throw new UnauthorizedException();
    }

    try {
      const payload = await this.accessTokenService.verify(token);

      request.auth = {
        userId: payload.sub,
        sessionId: payload.sid,
      };

      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}

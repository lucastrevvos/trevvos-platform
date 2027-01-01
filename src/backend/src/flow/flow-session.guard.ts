import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { DatabaseService } from "../database/database.service.js";
import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from "../identity/auth/authentication.guard.js";

// Flow requires a live Identity session, not merely an unexpired signed JWT.
// Scope this behavior to Flow to avoid changing KM One or Commerce contracts.
@Injectable()
export class FlowSessionGuard implements CanActivate {
  constructor(
    private readonly authentication: AuthenticationGuard,
    private readonly db: DatabaseService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.authentication.canActivate(context);
    const { auth } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!auth) throw new UnauthorizedException();
    const result = await this.db.query(
      "SELECT 1 FROM identity.sessions WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at > clock_timestamp()",
      [auth.sessionId, auth.userId],
    );
    if (!result.rowCount) throw new UnauthorizedException();
    return true;
  }
}

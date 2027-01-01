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

import {
  checkFlowSession,
  FLOW_SESSION_SQL,
  type FlowSessionRow,
} from "./flow-session-state.js";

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
    const result = await this.db.query<FlowSessionRow>(FLOW_SESSION_SQL, [
      auth.sessionId,
      auth.userId,
    ]);
    checkFlowSession(result.rows[0]);
    return true;
  }
}

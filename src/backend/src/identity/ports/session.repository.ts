import type { Session, RotationResult } from '../session.types.js';

export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');

export interface SessionRepository {
  create(userId: string, refreshTokenHash: string): Promise<Session>;

  rotate(
    currentTokenHash: string,
    nextTokenHash: string,
  ): Promise<RotationResult>;

  revoke(userId: string, sessionId: string): Promise<void>;
}

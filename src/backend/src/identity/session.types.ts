export interface Session {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export type RotationResult =
  | {
      status: 'rotated';
      session: Session;
    }
  | {
      status: 'invalid';
    }
  | {
      status: 'reused';
    };

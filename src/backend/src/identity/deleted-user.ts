import { UnauthorizedException } from '@nestjs/common';

/** Maps the database guard for deleted accounts (SQLSTATE TV410) to 401. */
export function rejectDeletedUser(error: unknown): never {
  if ((error as { code?: unknown } | null)?.code === 'TV410') {
    throw new UnauthorizedException();
  }
  throw error;
}

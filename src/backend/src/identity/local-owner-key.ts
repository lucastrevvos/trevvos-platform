import { createHash } from 'node:crypto';

/** Pseudonymous continuity marker, not a credential or an authorization token. */
export function deriveLocalOwnerKey(issuer: string, subject: string): string {
  return createHash('sha256')
    .update(JSON.stringify(['kmone-local-owner-v2', issuer, subject]))
    .digest('hex');
}

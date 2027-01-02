import {
  BadGatewayException, BadRequestException, ConflictException, Injectable, ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { AuthenticationContext } from '../../identity/auth/authentication.guard.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { authorizationUrl, digest, exchange, nonce, seal, settings, unseal } from './mercado-livre.js';

function configuration() {
  const config = settings(process.env);
  if (!config) throw new ServiceUnavailableException('Channel unavailable');
  return config;
}

function invalid() {
  return new BadRequestException('Invalid or expired authorization');
}

@Injectable()
export class MercadoLivreService {
  constructor(private readonly db: DatabaseService, private readonly orgs: OrganizationsService) {}

  async status(org: string, actor: AuthenticationContext) {
    configuration();
    return this.db.transaction(async client => {
      await this.orgs.authorize(client, actor.userId, org, 'channels:connect');
      const result = await client.query<{ seller_id: string }>(
        'SELECT seller_id FROM commerce.ml_connections WHERE organization_id=$1', [org]);
      const seller = result.rows[0];
      return seller ? { connected: true, sellerId: seller.seller_id } : { connected: false };
    });
  }

  async start(org: string, actor: AuthenticationContext) {
    const config = configuration();
    const state = nonce();
    const verifier = nonce();
    const hash = digest(state);
    await this.db.transaction(async client => {
      await this.orgs.authorize(client, actor.userId, org, 'channels:connect');
      await client.query('DELETE FROM commerce.ml_oauth_attempts WHERE expires_at <= now()');
      const existing = await client.query(
        'SELECT 1 FROM commerce.ml_connections WHERE organization_id = $1', [org]);
      if (existing.rowCount) throw new ConflictException('Channel already connected');
      await client.query(
        `INSERT INTO commerce.ml_oauth_attempts
         (state_hash, organization_id, user_id, session_id, verifier_box, expires_at)
         VALUES ($1,$2,$3,$4,$5,now() + interval '5 minutes')
         ON CONFLICT (organization_id, user_id, session_id) DO UPDATE SET
         state_hash=excluded.state_hash, verifier_box=excluded.verifier_box,
         expires_at=excluded.expires_at, receipt_hash=NULL, code_box=NULL`,
        [hash, org, actor.userId, actor.sessionId,
          seal(config.key, 'pkce:' + hash.toString('hex'), verifier)]);
    });
    return { authorizationUrl: authorizationUrl(config, state, verifier) };
  }

  async callback(state: unknown, code: unknown, error: unknown) {
    const config = configuration();
    if (typeof state !== 'string' || !/^[\w-]{43}$/.test(state)) throw invalid();
    const hash = digest(state);
    if (error !== undefined) {
      await this.db.query(
        'DELETE FROM commerce.ml_oauth_attempts WHERE state_hash=$1 AND receipt_hash IS NULL', [hash]);
      throw invalid();
    }
    if (typeof code !== 'string' || !/^\S{1,2048}$/.test(code)) throw invalid();
    const receipt = nonce();
    const stored = await this.db.query(
      `UPDATE commerce.ml_oauth_attempts SET receipt_hash=$2, code_box=$3,
       expires_at=LEAST(expires_at,now() + interval '90 seconds')
       WHERE state_hash=$1 AND receipt_hash IS NULL AND expires_at > now()`,
      [hash, digest(receipt), seal(config.key, 'code:' + hash.toString('hex'), code)]);
    if (stored.rowCount !== 1) throw invalid();
    return { receipt };
  }

  async complete(org: string, actor: AuthenticationContext, receipt: unknown) {
    const config = configuration();
    if (typeof receipt !== 'string' || !/^[\w-]{43}$/.test(receipt)) throw invalid();
    // Consume before the external call. No open transaction or automatic retry during OAuth.
    const attempt = await this.db.transaction(async client => {
      await this.orgs.authorize(client, actor.userId, org, 'channels:connect');
      const result = await client.query<{ state_hash: Buffer; verifier_box: Buffer; code_box: Buffer }>(
        `DELETE FROM commerce.ml_oauth_attempts WHERE receipt_hash=$1 AND organization_id=$2
         AND user_id=$3 AND session_id=$4 AND expires_at > now()
         RETURNING state_hash, verifier_box, code_box`,
        [digest(receipt), org, actor.userId, actor.sessionId]);
      if (!result.rows[0]) throw invalid();
      return result.rows[0];
    });
    const suffix = attempt.state_hash.toString('hex');
    let grant: Awaited<ReturnType<typeof exchange>>;
    try {
      grant = await exchange(config,
        unseal(config.key, 'code:' + suffix, attempt.code_box),
        unseal(config.key, 'pkce:' + suffix, attempt.verifier_box));
    } catch {
      throw new BadGatewayException('Authorization failed. Restart connection.');
    }
    const box = seal(config.key, 'tokens:' + org.toLowerCase() + ':' + grant.seller,
      JSON.stringify(grant.credentials));
    await this.db.transaction(async client => {
      await this.orgs.authorize(client, actor.userId, org, 'channels:connect');
      const result = await client.query(
        `INSERT INTO commerce.ml_connections
         (organization_id, seller_id, connected_by, credentials_box, expires_at)
         VALUES ($1,$2,$3,$4,now()+$5::integer * interval '1 second') ON CONFLICT DO NOTHING`,
        [org, grant.seller, actor.userId, box, grant.lifetime]);
      if (result.rowCount !== 1) throw new ConflictException('Channel already connected');
    });
    return { connected: true, sellerId: grant.seller };
  }
}

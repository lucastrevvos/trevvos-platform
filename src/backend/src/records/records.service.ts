import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { AuthenticationContext } from '../identity/auth/authentication.guard.js';
import { parseSync } from './records.input.js';

@Injectable()
export class RecordsService {
  constructor(private readonly database: DatabaseService) {}

  sync(auth: AuthenticationContext, body: unknown) {
    const input = parseSync(body);
    return this.database.transaction(async (client) => {
      const session = await client.query(
        `SELECT id FROM identity.sessions WHERE id=$1 AND user_id=$2
         AND revoked_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE`,
        [auth.sessionId, auth.userId],
      );
      if (session.rowCount !== 1) throw new UnauthorizedException();
      const driver = await client.query<{ id: string }>(
        'SELECT id FROM public.drivers WHERE user_id=$1 FOR UPDATE',
        [auth.userId],
      );
      if (driver.rowCount !== 1) throw new ForbiddenException();
      const scope = [driver.rows[0].id, input.stream];
      const response = { stream: input.stream, action: input.action };
      // A cancellation may arrive before the original enable. Keep the tombstone.
      if (input.action === 'revoke') {
        await client.query(
          `INSERT INTO public.driver_record_streams AS s
           (driver_id,stream_id,disclosure_version,revoked_at) VALUES ($1,$2,$3,now())
           ON CONFLICT (driver_id,stream_id) DO UPDATE SET revoked_at=coalesce(s.revoked_at, now())`,
          [...scope, String(input.version)],
        );
        await client.query(
          'DELETE FROM public.driver_records WHERE driver_id=$1 AND stream_id=$2',
          scope,
        );
        return response;
      }
      if (input.action === 'enable') {
        await client.query(
          `INSERT INTO public.driver_record_streams
           (driver_id,stream_id,disclosure_version,authorized_at) VALUES ($1,$2,$3,now())
           ON CONFLICT DO NOTHING`,
          [...scope, String(input.version)],
        );
      }
      const state = await client.query<{ last_seq: string }>(
        `SELECT last_seq FROM public.driver_record_streams WHERE driver_id=$1 AND stream_id=$2
         AND disclosure_version=$3 AND revoked_at IS NULL AND authorized_at IS NOT NULL`,
        [...scope, String(input.version)],
      );
      if (!state.rowCount) throw new ForbiddenException();
      if (input.action !== 'batch') return response;
      const last = Number(state.rows[0].last_seq);
      if (input.seq < last) throw new ConflictException();
      if (input.seq > last) {
        const params = [...scope, JSON.stringify(input.changes)];
        await client.query(
          `DELETE FROM public.driver_records WHERE driver_id=$1 AND stream_id=$2
           AND record_key IN (SELECT item->>'key' FROM jsonb_array_elements($3::jsonb) item
                              WHERE item->>'kind'='DELETE')`,
          params,
        );
        await client.query(
          `INSERT INTO public.driver_records(driver_id,stream_id,record_key,kind,occurred_at,amount_cents,details)
           SELECT $1,$2,item->>'key',item->>'kind',to_timestamp((item->>'atMs')::bigint / 1000.0),
                  (item->>'cents')::bigint, item - ARRAY['key','kind','atMs','cents']
           FROM jsonb_array_elements($3::jsonb) item WHERE item->>'kind'<>'DELETE'
           ON CONFLICT (driver_id,stream_id,record_key) DO UPDATE SET
             kind=EXCLUDED.kind, occurred_at=EXCLUDED.occurred_at, amount_cents=EXCLUDED.amount_cents,
             details=EXCLUDED.details, synced_at=now()`,
          params,
        );
        await client.query(
          'UPDATE public.driver_record_streams SET last_seq=$3 WHERE driver_id=$1 AND stream_id=$2',
          [...scope, input.seq],
        );
      }
      return { ...response, seq: input.seq };
    });
  }
}

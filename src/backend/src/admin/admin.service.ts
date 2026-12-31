import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service.js';
import { activeAdminSession } from '../identity/admin-session.js';
import type { AuthenticationContext } from '../identity/auth/authentication.guard.js';
import {
  driverPage,
  driverProfile,
  driverTotals,
} from '../drivers/admin-directory.js';
import { adminOffers } from '../offers/admin-offers.js';
import { syncMetrics, financeSummary } from '../records/admin-records.js';

function bad(): never {
  throw new BadRequestException();
}
export function parseAdmin(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return bad();
  const {
    action,
    id,
    ticket,
    search = '',
    page = 1,
    city = '',
  } = input as Record<string, unknown>;
  const keys = Object.keys(input);
  if (
    keys.some(
      (k) => !['action', 'id', 'ticket', 'search', 'page', 'city'].includes(k),
    )
  )
    return bad();
  if (action === 'overview' && keys.length === 1) return { action } as const;
  if (
    action === 'drivers' &&
    id === undefined &&
    ticket === undefined &&
    typeof search === 'string' &&
    search.length <= 100 &&
    !search.includes('\0') &&
    typeof page === 'number' &&
    Number.isInteger(page) &&
    page > 0 &&
    page <= 10000 &&
    typeof city === 'string' &&
    /^(?:\d{7})?$/.test(city)
  )
    return { action, search: search.trim(), page, city } as const;
  if (
    typeof id !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
  )
    return bad();
  if (action === 'profile' && keys.length === 2) return { action, id } as const;
  if (
    action === 'finance' &&
    keys.length === 3 &&
    typeof ticket === 'string' &&
    /^KM-\d{1,12}$/.test(ticket)
  )
    return { action, id, ticket } as const;
  return bad();
}
@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
  ) {}
  async execute(auth: AuthenticationContext, body: unknown) {
    const cmd = parseAdmin(body);
    const actor = auth.userId;
    if (
      this.config.get('KMONE_ADMIN_ENABLED') !== 'true' ||
      !actor ||
      this.config.get('KMONE_ADMIN_USER_ID') !== actor
    )
      throw new ForbiddenException();
    const result = await this.db.transaction(async (db) => {
      if (!(await activeAdminSession(db, auth)))
        throw new UnauthorizedException();
      let allowed = true;
      let remainingMs = 0;
      if (cmd.action === 'finance') {
        if (this.config.get('KMONE_ADMIN_SUPPORT_ENABLED') === 'true') {
          const grant = await db.query(
            `SELECT LEAST(60000, floor(extract(epoch FROM expires_at-clock_timestamp())*1000))::int AS remaining
             FROM kmone_admin.support_access
             WHERE ticket=$1 AND operator_id=$2 AND driver_id=$3 AND approved_at<=clock_timestamp()
             AND expires_at>clock_timestamp() AND revoked_at IS NULL`,
            [cmd.ticket, actor, cmd.id],
          );
          remainingMs = grant.rows[0]?.remaining ?? 0;
        }
        allowed = remainingMs > 0;
      }
      await db.query(
        'INSERT INTO kmone_admin.audit(actor,action,driver_id,ticket,allowed) VALUES($1,$2,$3,$4,$5)',
        [actor, cmd.action, cmd.id ?? null, cmd.ticket ?? null, allowed],
      );
      if (!allowed) return null;
      switch (cmd.action) {
        case 'overview':
          return {
            totals: await driverTotals(db),
            offers: await adminOffers(db, null),
            sync: await syncMetrics(db, null),
          };
        case 'drivers': {
          const list = await driverPage(db, cmd.search, cmd.city, cmd.page);
          return { list: list.slice(0, 20), more: list.length > 20 };
        }
        case 'profile': {
          const profile = await driverProfile(db, cmd.id);
          if (!profile) throw new NotFoundException();
          return {
            profile,
            offers: await adminOffers(db, cmd.id),
            sync: await syncMetrics(db, cmd.id),
            support: this.config.get('KMONE_ADMIN_SUPPORT_ENABLED') === 'true',
          };
        }
        case 'finance':
          return { remainingMs, summary: await financeSummary(db, cmd.id) };
      }
    });
    if (!result) throw new ForbiddenException();
    return result;
  }
}

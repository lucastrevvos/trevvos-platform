import { describe, it, expect, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import type { DatabaseService } from '../database/database.service.js';
import { AdminService, parseAdmin } from './admin.service.js';
const auth = {
  userId: '00000000-0000-4000-a000-000000000001',
  sessionId: '00000000-0000-4000-a000-000000000002',
};
const cmd = {
  action: 'finance',
  id: '00000000-0000-4000-a000-000000000003',
  ticket: 'KM-42',
};
function setup({
  enabled = true,
  support = true,
  session = true,
  remaining = 0,
  audit = true,
} = {}) {
  const query = vi.fn(async (sql: string, _values: unknown[]) => {
    if (sql.includes('identity.sessions')) return { rowCount: Number(session) };
    if (sql.includes('support_access'))
      return { rows: remaining ? [{ remaining }] : [] };
    if (sql.includes('INSERT INTO') && !audit) throw new Error('audit failed');
    return { rows: [] };
  });
  const db = {
    transaction: (fn: (client: unknown) => unknown) => fn({ query }),
  } as unknown as DatabaseService;
  const config = new ConfigService({
    KMONE_ADMIN_ENABLED: String(enabled),
    KMONE_ADMIN_USER_ID: auth.userId,
    KMONE_ADMIN_SUPPORT_ENABLED: String(support),
  });
  return { query, service: new AdminService(db, config) };
}
describe('KM One admin', () => {
  it.each([
    {},
    { ...cmd, id: 'bad' },
    { ...cmd, ticket: 'KM-x' },
    { ...cmd, details: true },
    { action: 'drivers', page: 0 },
    { action: 'drivers', city: 'SC' },
  ])('rejects invalid commands %j', (input) => {
    expect(() => parseAdmin(input)).toThrow(BadRequestException);
  });
  it('fails closed before querying data', async () => {
    for (const enabled of [false, true]) {
      const { query, service } = setup({ enabled });
      await expect(
        service.execute(enabled ? { ...auth, userId: cmd.id } : auth, cmd),
      ).rejects.toThrow(ForbiddenException);
      expect(query).not.toHaveBeenCalled();
    }
  });
  it('rejects a revoked session', async () => {
    const { query, service } = setup({ session: false });
    await expect(service.execute(auth, cmd)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(query).toHaveBeenCalledTimes(1);
  });
  it.each([true, false])(
    'audits refusals with support enabled = %s',
    async (support) => {
      const { query, service } = setup({ support });
      await expect(service.execute(auth, cmd)).rejects.toThrow(
        ForbiddenException,
      );
      expect(query).toHaveBeenLastCalledWith(
        expect.stringContaining('INSERT INTO kmone_admin.audit'),
        [auth.userId, 'finance', cmd.id, cmd.ticket, false],
      );
      expect(
        query.mock.calls.some(([sql]) => sql.includes('amount_cents')),
      ).toBe(false);
    },
  );
  it('requires a matching grant and returns bounded totals', async () => {
    const { query, service } = setup({ remaining: 2500 });
    await expect(service.execute(auth, cmd)).resolves.toEqual({
      remainingMs: 2500,
      summary: [],
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('support_access'),
      [cmd.ticket, auth.userId, cmd.id],
    );
  });
  it('fails closed on audit errors', async () => {
    const { query, service } = setup({ remaining: 500, audit: false });
    await expect(service.execute(auth, cmd)).rejects.toThrow('audit failed');
    expect(query).toHaveBeenLastCalledWith(
      expect.stringContaining('INSERT INTO'),
      expect.any(Array),
    );
  });
  it('keeps search text out of audit and SQL', async () => {
    const { query, service } = setup();
    const search = "O'Neil%";
    await service.execute(auth, { action: 'drivers', search, page: 2 });
    expect(query.mock.calls[1][1]).toEqual([
      auth.userId,
      'drivers',
      null,
      null,
      true,
    ]);
    expect(query.mock.calls[2][0]).not.toContain(search);
    expect(query.mock.calls[2][1]).toEqual([search, '', 20]);
  });
});

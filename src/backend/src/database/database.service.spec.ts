import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from './database.service.js';

const pool = vi.hoisted(() => ({
  on: vi.fn<(event: 'error', listener: (error: Error) => void) => void>(),
}));

vi.mock('pg', () => ({
  Pool: vi.fn(function () {
    return pool;
  }),
}));

describe('DatabaseService pool errors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should handle an idle connection error without logging its sensitive details', () => {
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    new DatabaseService(
      new ConfigService({
        DATABASE_URL: 'postgresql://fake:fake@localhost/fake',
      }),
    );

    expect(pool.on).toHaveBeenCalledWith('error', expect.any(Function));
    const listener = pool.on.mock.calls[0]![1];
    expect(() =>
      listener(
        new Error('postgresql://secret:password@private-host/private-db'),
      ),
    ).not.toThrow();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'Unexpected error on an idle PostgreSQL connection.',
    );
  });
});

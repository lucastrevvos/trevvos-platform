import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /health should return application status', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('should connect to PostgreSQL', async () => {
    const database = app.get(DatabaseService);

    const result = await database.query<{
      connection_test: number;
    }>('SELECT 1 AS connection_test');

    expect(result.rows).toEqual([{ connection_test: 1 }]);
  });

  it('should enforce PostgreSQL safety timeouts', async () => {
    const database = app.get(DatabaseService);

    const result = await database.query<{
      statement_timeout: number;
      lock_timeout: number;
      idle_in_transaction_session_timeout: number;
    }>(`SELECT
      (EXTRACT(EPOCH FROM current_setting('statement_timeout')::interval) * 1000)::int AS statement_timeout,
      (EXTRACT(EPOCH FROM current_setting('lock_timeout')::interval) * 1000)::int AS lock_timeout,
      (EXTRACT(EPOCH FROM current_setting('idle_in_transaction_session_timeout')::interval) * 1000)::int AS idle_in_transaction_session_timeout`);

    expect(result.rows).toEqual([
      {
        statement_timeout: 15_000,
        lock_timeout: 5_000,
        idle_in_transaction_session_timeout: 30_000,
      },
    ]);
  });
});

import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { DriversService } from '../src/drivers/drivers.service.js';
import { DATA_SHARING_DISCLOSURE_VERSION } from '../src/drivers/data-sharing.config.js';
import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('Collective offers (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let drivers: DriversService;
  let tokens: AccessTokenService;
  const users: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get(DatabaseService);
    drivers = app.get(DriversService);
    tokens = app.get(AccessTokenService);
  });

  afterAll(async () => {
    if (!app) return;
    try {
      await db.transaction(async (client) => {
        await client.query(
          'DELETE FROM public.collective_offers WHERE driver_id IN (SELECT id FROM public.drivers WHERE user_id = ANY($1::uuid[]))',
          [users],
        );
        await client.query('DELETE FROM public.drivers WHERE user_id = ANY($1::uuid[])', [users]);
        await client.query('DELETE FROM identity.sessions WHERE user_id = ANY($1::uuid[])', [users]);
        await client.query('DELETE FROM identity.users WHERE id = ANY($1::uuid[])', [users]);
      });
    } finally {
      await app.close();
    }
  });

  async function fixture(authorized: boolean) {
    const userId = randomUUID();
    const sessionId = randomUUID();
    users.push(userId);
    await db.query('INSERT INTO identity.users(id) VALUES ($1)', [userId]);
    await db.query(
      "INSERT INTO identity.sessions(id, user_id, expires_at) VALUES ($1, $2, clock_timestamp() + interval '30 days')",
      [sessionId, userId],
    );
    const driver = await drivers.register(userId);
    await drivers.setWorkCity(userId, sessionId, '4205407');
    if (authorized) await drivers.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);
    const status = await drivers.getDataSharingAuthorization(userId);
    const time = await db.query<{ now: Date }>('SELECT clock_timestamp() AS now');
    const observedAt = new Date(time.rows[0].now.getTime() + 10).toISOString();
    return {
      userId, sessionId, driverId: driver.id,
      token: await tokens.issue(userId, sessionId),
      offer: {
        eventId: randomUUID(),
        authorizationAt: status?.authorizedAt?.toISOString() ?? observedAt,
        observedAt,
        platform: 'UBER',
        cityIbgeCode: '4205407',
        citySource: 'declared',
        fareCents: 1850,
        pickupDistanceM: 1500,
        tripDistanceM: 7200,
        pickupDurationS: null,
        tripDurationS: 900,
        pickupDistanceSource: 'reported',
        tripDistanceSource: 'estimated',
        pickupDurationSource: null,
        tripDurationSource: 'reported',
      },
    };
  }

  function send(token: string, body: object) {
    return request(app.getHttpServer()).post('/offers')
      .set('Authorization', `Bearer ${token}`).send(body);
  }

  it('rejects unauthenticated requests', async () => {
    await request(app.getHttpServer()).post('/offers').send({}).expect(401);
  });

  it('denies collection before authorization', async () => {
    const f = await fixture(false);
    await send(f.token, f.offer).expect(403);
  });

  it.each(['1', '2', '3'])('rejects offers under legacy grant %s', async (version) => {
    const f = await fixture(true);
    await db.query('UPDATE public.drivers SET disclosure_version = $1 WHERE user_id = $2', [version, f.userId]);
    await send(f.token, f.offer).expect(403);
  });

  it('records only the authenticated driver and deduplicates concurrent submissions', async () => {
    const f = await fixture(true);
    const responses = await Promise.all([
      send(f.token, f.offer).expect(200),
      send(f.token, f.offer).expect(200),
    ]);
    expect(responses.map((r) => r.body.status).sort()).toEqual(['duplicate', 'recorded']);
    const saved = await db.query(
      'SELECT driver_id, fare_cents, trip_distance_source, city_source FROM public.collective_offers WHERE event_id = $1',
      [f.offer.eventId],
    );
    expect(saved.rows).toEqual([{ driver_id: f.driverId, fare_cents: 1850, trip_distance_source: 'estimated', city_source: 'declared' }]);
    await send(f.token, { ...f.offer, fareCents: 2000 }).expect(409);
  });

  it('keeps declared and detected cities distinct and rejects a stale fallback', async () => {
    const f = await fixture(true);
    await send(f.token, { ...f.offer, cityIbgeCode: '3550308' }).expect(400);
    await send(f.token, { ...f.offer, cityIbgeCode: '3550308', citySource: 'detected' }).expect(200);
    await drivers.setWorkCity(f.userId, f.sessionId, '3550308');
    await send(f.token, { ...f.offer, eventId: randomUUID() }).expect(400);
    const saved = await db.query('SELECT city_ibge_code, city_source FROM public.collective_offers WHERE event_id = $1', [f.offer.eventId]);
    expect(saved.rows).toEqual([{ city_ibge_code: '3550308', city_source: 'detected' }]);
  });

  it('rejects raw or identifying fields and old offers', async () => {
    const f = await fixture(true);
    await send(f.token, { ...f.offer, rawText: 'fixture' }).expect(400);
    await send(f.token, { ...f.offer, cityIbgeCode: '9999999' }).expect(400);
    await send(f.token, { ...f.offer, driverId: randomUUID() }).expect(400);
    await send(f.token, { ...f.offer, observedAt: '2020-01-01T00:00:00.000Z' }).expect(403);
  });

  it('rejects a revoked authorization and stale authorization after reacceptance', async () => {
    const f = await fixture(true);
    await drivers.revokeDataSharing(f.userId);
    await send(f.token, f.offer).expect(403);
    // Ensure the next authorization has a distinct millisecond representation.
    await db.query('SELECT pg_sleep(0.01)');
    await drivers.authorizeDataSharing(f.userId, DATA_SHARING_DISCLOSURE_VERSION);
    await send(f.token, f.offer).expect(403);
  });

  it('rejects access tokens from a revoked session', async () => {
    const f = await fixture(true);
    await db.query('UPDATE identity.sessions SET revoked_at = clock_timestamp() WHERE id = $1', [f.sessionId]);
    await send(f.token, f.offer).expect(401);
  });
});

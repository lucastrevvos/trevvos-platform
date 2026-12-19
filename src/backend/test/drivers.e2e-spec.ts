import { randomUUID } from 'node:crypto';

import { BadRequestException, type INestApplication } from '@nestjs/common';

import { Test } from '@nestjs/testing';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';

import { DatabaseService } from '../src/database/database.service.js';

import { DriversService } from '../src/drivers/drivers.service.js';

import { DATA_SHARING_DISCLOSURE_VERSION } from '../src/drivers/data-sharing.config.js';

import request from 'supertest';

import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

describe('DriversService (integration)', () => {
  let app: INestApplication;
  let database: DatabaseService;
  let service: DriversService;
  let accessTokenService: AccessTokenService;

  const userIds: string[] = [];

  async function createUser(): Promise<string> {
    const userId = randomUUID();

    userIds.push(userId);

    await database.query(
      `INSERT INTO identity.users (id)
       VALUES ($1)`,
      [userId],
    );

    return userId;
  }

  async function createAccessToken(userId: string): Promise<string> {
    const sessionId = randomUUID();
    await database.query(
      "INSERT INTO identity.sessions(id, user_id, expires_at) VALUES ($1, $2, clock_timestamp() + interval '1 day')",
      [sessionId, userId],
    );
    return accessTokenService.issue(userId, sessionId);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    await app.init();

    database = app.get(DatabaseService);
    service = app.get(DriversService);
    accessTokenService = app.get(AccessTokenService);
  });

  afterAll(async () => {
    if (!app) return;

    try {
      if (database) {
        await database.transaction(async (client) => {
          await client.query(
            `DELETE FROM public.drivers
             WHERE user_id = ANY($1::uuid[])`,
            [userIds],
          );

          await client.query(
            'DELETE FROM identity.sessions WHERE user_id = ANY($1::uuid[])',
            [userIds],
          );
          await client.query(
            `DELETE FROM identity.users
             WHERE id = ANY($1::uuid[])`,
            [userIds],
          );
        });
      }
    } finally {
      await app.close();
    }
  });

  it('should register a driver', async () => {
    const userId = await createUser();

    const driver = await service.register(userId);

    expect(driver.id).toBeDefined();
    expect(driver.userId).toBe(userId);
    expect(driver.createdAt).toBeInstanceOf(Date);

    const persisted = await service.findByUserId(userId);

    expect(persisted).toEqual(driver);
  });

  it('should register a driver idempotently', async () => {
    const userId = await createUser();

    const first = await service.register(userId);
    const second = await service.register(userId);

    expect(second).toEqual(first);
  });

  it('should prevent duplicate concurrent registration', async () => {
    const userId = await createUser();

    const [first, second] = await Promise.all([
      service.register(userId),
      service.register(userId),
    ]);

    expect(second.id).toBe(first.id);

    const result = await database.query<{
      total: number;
    }>(
      `SELECT COUNT(*)::int AS total
       FROM public.drivers
       WHERE user_id = $1`,
      [userId],
    );

    expect(result.rows[0]?.total).toBe(1);
  });

  it('should return undefined for an unregistered user', async () => {
    const userId = await createUser();

    const driver = await service.findByUserId(userId);

    expect(driver).toBeUndefined();
  });

  it('should deny sharing by default', async () => {
    const userId = await createUser();

    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);

    expect(await service.getDataSharingAuthorization(userId)).toEqual({
      authorizedAt: null,
      disclosureVersion: null,
      revokedAt: null,
    });

    expect(await service.canShareData(userId)).toBe(false);
  });

  it('should authorize data sharing idempotently', async () => {
    const userId = await createUser();

    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);

    await service.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);

    const first = await service.getDataSharingAuthorization(userId);

    expect(first).toEqual({
      authorizedAt: expect.any(Date),
      disclosureVersion: DATA_SHARING_DISCLOSURE_VERSION,
      revokedAt: null,
    });

    await service.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);

    const second = await service.getDataSharingAuthorization(userId);

    expect(second).toEqual(first);

    expect(await service.canShareData(userId)).toBe(true);
  });

  it('should revoke and restore data sharing authorization', async () => {
    const userId = await createUser();

    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);

    await service.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);

    await service.revokeDataSharing(userId);

    const revoked = await service.getDataSharingAuthorization(userId);

    expect(revoked?.revokedAt).toBeInstanceOf(Date);

    expect(await service.canShareData(userId)).toBe(false);

    await service.revokeDataSharing(userId);

    expect(await service.getDataSharingAuthorization(userId)).toEqual(revoked);

    await service.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);

    expect(await service.canShareData(userId)).toBe(true);

    const restored = await service.getDataSharingAuthorization(userId);

    expect(restored?.revokedAt).toBeNull();
  });

  it('should reject an unsupported disclosure version', async () => {
    const userId = await createUser();

    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);

    await expect(
      service.authorizeDataSharing(userId, 'unsupported-version'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(await service.canShareData(userId)).toBe(false);
  });

  it.each(['1', '2', '3'])('should reject legacy disclosure %s', async (version) => {
    const userId = await createUser();
    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);
    await expect(service.authorizeDataSharing(userId, version)).rejects.toBeInstanceOf(BadRequestException);
    expect(await service.canShareData(userId)).toBe(false);
  });

  it.each(['1', '2', '3'])('should require explicit reauthorization of legacy grant %s', async (version) => {
    const userId = await createUser();
    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);
    await database.query(
      `UPDATE public.drivers
       SET disclosure_version = $1,
           data_sharing_authorized_at = clock_timestamp() - interval '1 day'
       WHERE user_id = $2`,
      [version, userId],
    );
    const legacy = await service.getDataSharingAuthorization(userId);
    expect(await service.canShareData(userId)).toBe(false);
    await service.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);
    const current = await service.getDataSharingAuthorization(userId);
    expect(current?.disclosureVersion).toBe(DATA_SHARING_DISCLOSURE_VERSION);
    expect(current!.authorizedAt!.getTime()).toBeGreaterThan(legacy!.authorizedAt!.getTime());
    expect(await service.canShareData(userId)).toBe(true);
  });

  it('should deny sharing with an outdated authorization', async () => {
    const userId = await createUser();

    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);

    await service.authorizeDataSharing(userId, DATA_SHARING_DISCLOSURE_VERSION);

    await database.query(
      `UPDATE public.drivers
     SET disclosure_version = $1
     WHERE user_id = $2`,
      ['outdated-version', userId],
    );

    expect(await service.canShareData(userId)).toBe(false);
  });

  it('should complete the driver registration and sharing lifecycle', async () => {
    const userId = await createUser();
    const token = await createAccessToken(userId);

    const authorization = `Bearer ${token}`;

    const registered = await request(app.getHttpServer())
      .post('/drivers/register')
      .set('Authorization', authorization)
      .expect(200);

    expect(registered.body.userId).toBe(userId);

    const repeated = await request(app.getHttpServer())
      .post('/drivers/register')
      .set('Authorization', authorization)
      .expect(200);

    expect(repeated.body).toEqual(registered.body);

    const initial = await request(app.getHttpServer())
      .get('/drivers/me')
      .set('Authorization', authorization)
      .expect(200);

    expect(initial.body.dataSharing).toEqual({
      authorizedAt: null,
      disclosureVersion: null,
      revokedAt: null,
    });

    expect(initial.body.workCityIbgeCode).toBeNull();
    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .set('Authorization', authorization)
      .send({ authorized: true, disclosureVersion: DATA_SHARING_DISCLOSURE_VERSION })
      .expect(400);
    await request(app.getHttpServer())
      .put('/drivers/me/work-city')
      .set('Authorization', authorization)
      .send({ workCityIbgeCode: '9999999' })
      .expect(400);
    const city = await request(app.getHttpServer())
      .put('/drivers/me/work-city')
      .set('Authorization', authorization)
      .send({ workCityIbgeCode: '4205407' })
      .expect(200);
    expect(city.body.workCityIbgeCode).toBe('4205407');
    expect(initial.body.currentDisclosureVersion).toBe(
      DATA_SHARING_DISCLOSURE_VERSION,
    );

    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .set('Authorization', authorization)
      .send({
        authorized: true,
        disclosureVersion: DATA_SHARING_DISCLOSURE_VERSION,
      })
      .expect(204);

    expect(await service.canShareData(userId)).toBe(true);

    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .set('Authorization', authorization)
      .send({
        authorized: false,
      })
      .expect(204);

    expect(await service.canShareData(userId)).toBe(false);
  });

  it('should protect all driver endpoints', async () => {
    await request(app.getHttpServer()).post('/drivers/register').expect(401);

    await request(app.getHttpServer()).get('/drivers/me').expect(401);

    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .send({ authorized: false })
      .expect(401);
  });

  it('should reject invalid data sharing requests', async () => {
    const userId = await createUser();

    await service.register(userId);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userId]);

    const token = await createAccessToken(userId);

    const invalidBodies = [
      { authorized: 'true' },
      { authorized: true },
      {
        authorized: true,
        disclosureVersion: 'unsupported-version',
      },
    ];

    for (const body of invalidBodies) {
      await request(app.getHttpServer())
        .put('/drivers/me/data-sharing')
        .set('Authorization', `Bearer ${token}`)
        .send(body)
        .expect(400);
    }

    expect(await service.canShareData(userId)).toBe(false);
  });

  it('should prevent authorization on behalf of another driver', async () => {
    const userA = await createUser();
    const userB = await createUser();

    await service.register(userA);
    await database.query("UPDATE public.drivers SET work_city_ibge_code = '4205407', work_city_updated_at = clock_timestamp() WHERE user_id = $1", [userA]);
    await service.register(userB);

    const token = await createAccessToken(userA);

    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .set('Authorization', `Bearer ${token}`)
      .send({
        authorized: true,
        disclosureVersion: DATA_SHARING_DISCLOSURE_VERSION,
        userId: userB,
      })
      .expect(400);

    expect(await service.canShareData(userA)).toBe(false);

    expect(await service.canShareData(userB)).toBe(false);

    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .set('Authorization', `Bearer ${token}`)
      .send({
        authorized: true,
        disclosureVersion: DATA_SHARING_DISCLOSURE_VERSION,
      })
      .expect(204);

    expect(await service.canShareData(userA)).toBe(true);

    expect(await service.canShareData(userB)).toBe(false);
  });

  it('should return not found for an unregistered driver', async () => {
    const userId = await createUser();

    const token = await createAccessToken(userId);

    await request(app.getHttpServer())
      .get('/drivers/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    await request(app.getHttpServer())
      .put('/drivers/me/data-sharing')
      .set('Authorization', `Bearer ${token}`)
      .send({
        authorized: true,
        disclosureVersion: DATA_SHARING_DISCLOSURE_VERSION,
      })
      .expect(404);
  });
});

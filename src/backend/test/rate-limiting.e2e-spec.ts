import type { INestApplication } from '@nestjs/common';

import { Test } from '@nestjs/testing';

import request from 'supertest';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../src/app.module.js';

import { AuthChallengeService } from '../src/identity/auth/auth-challenge.service.js';

describe('Rate Limiting (e2e)', () => {
  let app: INestApplication;

  const issue = vi.fn(async () => {
    return 'a'.repeat(64);
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AuthChallengeService)
      .useValue({ issue })
      .compile();

    app = moduleRef.createNestApplication();

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('should limit authentication challenge requests', async () => {
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer())
        .post('/identity/auth/challenge')
        .expect(201);
    }

    await request(app.getHttpServer())
      .post('/identity/auth/challenge')
      .expect(429);

    expect(issue).toHaveBeenCalledTimes(10);
  });

  it('should limit Google login requests', async () => {
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer())
        .post('/identity/auth/google')
        .send({ idToken: 123 })
        .expect(400);
    }

    await request(app.getHttpServer())
      .post('/identity/auth/google')
      .send({ idToken: 123 })
      .expect(429);
  });

  it('should apply a higher limit to refresh requests', async () => {
    for (let i = 0; i < 30; i++) {
      await request(app.getHttpServer())
        .post('/identity/auth/refresh')
        .send({ refreshToken: 'invalid' })
        .expect(400);
    }

    await request(app.getHttpServer())
      .post('/identity/auth/refresh')
      .send({ refreshToken: 'invalid' })
      .expect(429);
  });
});

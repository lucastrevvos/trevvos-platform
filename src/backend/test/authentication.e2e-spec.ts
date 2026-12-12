import { randomUUID } from 'node:crypto';

import {
  Controller,
  Get,
  Req,
  UseGuards,
  type INestApplication,
} from '@nestjs/common';

import { Test } from '@nestjs/testing';
import request from 'supertest';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';

import { IdentityModule } from '../src/identity/identity.module.js';

import { AccessTokenService } from '../src/identity/auth/access-token.service.js';

import {
  AuthenticationGuard,
  type AuthenticatedRequest,
} from '../src/identity/auth/authentication.guard.js';

@Controller('test-auth')
class TestAuthenticationController {
  @Get()
  @UseGuards(AuthenticationGuard)
  getIdentity(@Req() req: AuthenticatedRequest) {
    return req.auth;
  }
}

describe('AuthenticationGuard (e2e)', () => {
  let app: INestApplication;
  let accessTokenService: AccessTokenService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, IdentityModule],
      controllers: [TestAuthenticationController],
    }).compile();

    app = moduleRef.createNestApplication();

    await app.init();

    accessTokenService = app.get(AccessTokenService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('should reject a request without a token', async () => {
    await request(app.getHttpServer()).get('/test-auth').expect(401);
  });

  it('should reject an invalid token', async () => {
    await request(app.getHttpServer())
      .get('/test-auth')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401);
  });

  it('should authenticate a valid token', async () => {
    const userId = randomUUID();
    const sessionId = randomUUID();

    const token = await accessTokenService.issue(userId, sessionId);

    const response = await request(app.getHttpServer())
      .get('/test-auth')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body).toEqual({
      userId,
      sessionId,
    });
  });
});

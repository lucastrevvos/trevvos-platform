import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';

@Injectable()
export class GoogleAuthService {
  private readonly client = new OAuth2Client();
  private readonly clientId: string;

  constructor(configService: ConfigService) {
    this.clientId = configService.getOrThrow<string>('GOOGLE_CLIENT_ID');

    if (!this.clientId.trim()) {
      throw new Error('GOOGLE_CLIENT_ID is required');
    }
  }

  async verifyIdToken(idToken: string, audience = this.clientId) {
    const ticket = await this.client.verifyIdToken({
      idToken,
      audience,
    });

    const payload = ticket.getPayload();

    if (!payload?.sub) {
      throw new Error('Invalid Google identity');
    }

    return {
      issuer: 'https://accounts.google.com',
      subject: payload.sub,
      email: payload.email_verified ? (payload.email ?? null) : null,
      displayName: payload.name ?? null,
      nonce: payload.nonce ?? null,
    };
  }
}

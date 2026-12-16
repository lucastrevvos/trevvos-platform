import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { OfferDto } from './offer.dto.js';
import { offerHash, validateOffer } from './offers.service.js';

const valid: OfferDto = {
  eventId: 'b8c8b674-54a0-4fab-8ca0-8d80b9db870c',
  authorizationAt: '2026-12-16T00:00:00.000Z',
  observedAt: '2026-12-16T00:01:00.000Z',
  platform: 'UBER',
  cityIbgeCode: '4205407',
  fareCents: 1850,
  pickupDistanceM: 1500,
  tripDistanceM: 7200,
  pickupDurationS: null,
  tripDurationS: 900,
  pickupDistanceSource: 'reported',
  tripDistanceSource: 'estimated',
  pickupDurationSource: null,
  tripDurationSource: 'reported',
};

async function errors(value: object) {
  return validate(plainToInstance(OfferDto, value), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

describe('Collective offer contract', () => {
  it('accepts separated metrics and explicit nulls', async () => {
    expect(await errors(valid)).toEqual([]);
    expect(() => validateOffer(valid)).not.toThrow();
  });

  it.each([
    { fareCents: 0 },
    { fareCents: '1850' },
    { cityIbgeCode: 'Florianópolis' },
    { platform: 'UNKNOWN' },
    { tripDistanceM: -1 },
    { tripDistanceSource: 'guessed' },
    { pickupDurationS: undefined },
    { rawText: 'not allowed' },
    { latitude: -27 },
    { driverId: 'not allowed' },
    { observedAt: '2026-12-16' },
  ])('rejects invalid or extra fields: %j', async (patch) => {
    expect(await errors({ ...valid, ...patch })).not.toHaveLength(0);
  });

  it('rejects inconsistent metric provenance', () => {
    expect(() => validateOffer({ ...valid, tripDistanceSource: null }))
      .toThrow(BadRequestException);
    expect(() => validateOffer({ ...valid, pickupDurationSource: 'reported' }))
      .toThrow(BadRequestException);
  });

  it('hashes equivalent payloads deterministically and detects changes', () => {
    expect(offerHash({ ...valid })).toBe(offerHash(valid));
    expect(offerHash({ ...valid, fareCents: 1900 })).not.toBe(offerHash(valid));
  });
});

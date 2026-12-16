import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { DATA_SHARING_DISCLOSURE_VERSION } from '../drivers/data-sharing.config.js';
import type { AuthenticationContext } from '../identity/auth/authentication.guard.js';
import type { OfferDto } from './offer.dto.js';
import { isKnownMunicipality } from './ibge-municipalities.js';

export function validateOffer(offer: OfferDto): void {
  if (!isKnownMunicipality(offer.cityIbgeCode)) {
    throw new BadRequestException('Unknown IBGE municipality code');
  }
  if (offer.citySource !== 'detected' && offer.citySource !== 'declared') {
    throw new BadRequestException('Invalid municipality source');
  }
  for (const [value, source] of [
    [offer.pickupDistanceM, offer.pickupDistanceSource],
    [offer.tripDistanceM, offer.tripDistanceSource],
    [offer.pickupDurationS, offer.pickupDurationSource],
    [offer.tripDurationS, offer.tripDurationSource],
  ]) {
    if ((value === null) !== (source === null)) {
      throw new BadRequestException('Each known metric needs its source');
    }
  }
  // Reject noncanonical timestamps even if a date parser normalizes them.
  for (const value of [offer.authorizationAt, offer.observedAt]) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
      throw new BadRequestException('Invalid timestamp');
    }
  }
}

export function offerHash(offer: OfferDto): string {
  // Fixed order; never include arbitrary properties, OCR text or addresses.
  return createHash('sha256')
    .update(JSON.stringify([
      offer.authorizationAt, offer.observedAt, offer.platform,
      offer.cityIbgeCode, offer.citySource, offer.fareCents,
      offer.pickupDistanceM, offer.tripDistanceM,
      offer.pickupDurationS, offer.tripDurationS,
      offer.pickupDistanceSource, offer.tripDistanceSource,
      offer.pickupDurationSource, offer.tripDurationSource,
    ]))
    .digest('hex');
}

@Injectable()
export class OffersService {
  constructor(private readonly database: DatabaseService) {}

  async record(auth: AuthenticationContext, offer: OfferDto) {
    validateOffer(offer);
    const hash = offerHash(offer);

    return this.database.transaction(async (client) => {
      // Lock session first, then driver. Logout and consent updates serialize
      // with ingestion instead of leaving a check/insert race.
      const session = await client.query(
        `SELECT id FROM identity.sessions
         WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
           AND expires_at > clock_timestamp()
         FOR UPDATE`,
        [auth.sessionId, auth.userId],
      );
      if (session.rowCount !== 1) throw new UnauthorizedException();

      const driver = await client.query<{ id: string; declared_city_valid: boolean }>(
        `SELECT id, (work_city_ibge_code = $5 AND $4::timestamptz >= work_city_updated_at) AS declared_city_valid
         FROM public.drivers
         WHERE user_id = $1
           AND work_city_ibge_code IS NOT NULL
           AND data_sharing_authorized_at IS NOT NULL
           AND data_sharing_revoked_at IS NULL
           AND disclosure_version = $2
           AND date_trunc('milliseconds', data_sharing_authorized_at) = $3::timestamptz
           AND $4::timestamptz >= data_sharing_authorized_at
         FOR UPDATE`,
        [auth.userId, DATA_SHARING_DISCLOSURE_VERSION,
          offer.authorizationAt, offer.observedAt, offer.cityIbgeCode],
      );
      const driverId = driver.rows[0]?.id;
      if (!driverId) throw new ForbiddenException('Current sharing authorization required');

      const existing = await client.query<{ payload_hash: string }>(
        `SELECT payload_hash FROM public.collective_offers
         WHERE driver_id = $1 AND event_id = $2`,
        [driverId, offer.eventId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].payload_hash !== hash) {
          throw new ConflictException('Event ID already used');
        }
        return { eventId: offer.eventId, status: 'duplicate' as const };
      }

      if (offer.citySource === 'declared' && driver.rows[0]?.declared_city_valid !== true) {
        throw new BadRequestException('Declared municipality differs from current driver profile');
      }

      // The client clock is untrusted. Accept only recent observations with
      // a small future tolerance; never import the local historical database.
      const time = await client.query<{ valid: boolean }>(
        `SELECT $1::timestamptz BETWEEN
           clock_timestamp() - interval '24 hours'
           AND clock_timestamp() + interval '2 minutes' AS valid`,
        [offer.observedAt],
      );
      if (!time.rows[0]?.valid) {
        throw new BadRequestException('Observation outside collection window');
      }

      await client.query(
        `INSERT INTO public.collective_offers (
           driver_id, event_id, authorization_at, disclosure_version,
           observed_at, platform, city_ibge_code, fare_cents,
           pickup_distance_m, trip_distance_m, pickup_duration_s, trip_duration_s,
           pickup_distance_source, trip_distance_source,
           pickup_duration_source, trip_duration_source, payload_hash, city_source
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [driverId, offer.eventId, offer.authorizationAt, DATA_SHARING_DISCLOSURE_VERSION,
          offer.observedAt, offer.platform, offer.cityIbgeCode, offer.fareCents,
          offer.pickupDistanceM, offer.tripDistanceM, offer.pickupDurationS,
          offer.tripDurationS, offer.pickupDistanceSource, offer.tripDistanceSource,
          offer.pickupDurationSource, offer.tripDurationSource, hash, offer.citySource],
      );
      return { eventId: offer.eventId, status: 'recorded' as const };
    });
  }
}

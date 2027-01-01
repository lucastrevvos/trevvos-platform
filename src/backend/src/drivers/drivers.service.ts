import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { rejectDeletedUser } from '../identity/deleted-user.js';
import { DatabaseService } from '../database/database.service.js';

import { DATA_SHARING_DISCLOSURE_VERSION } from './data-sharing.config.js';

import { isKnownMunicipality } from '../offers/ibge-municipalities.js';
import type { Driver, DataSharingAuthorization } from './driver.types.js';

@Injectable()
export class DriversService {
  constructor(private readonly database: DatabaseService) {}

  async register(userId: string): Promise<Driver> {
    const result = await this.database.query<Driver>(
      `INSERT INTO public.drivers (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING
       RETURNING
         id,
         user_id AS "userId",
         created_at AS "createdAt",
         work_city_ibge_code AS "workCityIbgeCode",
         work_city_updated_at AS "workCityUpdatedAt"`,
      [userId],
    ).catch(rejectDeletedUser);

    const created = result.rows[0];

    if (created) {
      return created;
    }

    const existing = await this.findByUserId(userId);

    if (!existing) {
      throw new Error('Failed to register driver');
    }

    return existing;
  }

  async findByUserId(userId: string): Promise<Driver | undefined> {
    const result = await this.database.query<Driver>(
      `SELECT
         id,
         user_id AS "userId",
         created_at AS "createdAt",
         work_city_ibge_code AS "workCityIbgeCode",
         work_city_updated_at AS "workCityUpdatedAt"
       FROM public.drivers
       WHERE user_id = $1`,
      [userId],
    );

    return result.rows[0];
  }

  async setWorkCity(userId: string, sessionId: string, code: string): Promise<Driver> {
    if (!isKnownMunicipality(code)) {
      throw new BadRequestException('Unknown IBGE municipality code');
    }

    return this.database.transaction(async (client) => {
      const session = await client.query(
        `SELECT id FROM identity.sessions
         WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
           AND expires_at > clock_timestamp()
         FOR UPDATE`,
        [sessionId, userId],
      );
      if (session.rowCount !== 1) throw new UnauthorizedException();

      const result = await client.query<Driver>(
        `UPDATE public.drivers
         SET work_city_updated_at = CASE WHEN work_city_ibge_code = $2
               THEN work_city_updated_at ELSE clock_timestamp() END,
             work_city_ibge_code = $2
         WHERE user_id = $1
         RETURNING id, user_id AS "userId", created_at AS "createdAt",
                   work_city_ibge_code AS "workCityIbgeCode",
                   work_city_updated_at AS "workCityUpdatedAt"`,
        [userId, code],
      );
      const driver = result.rows[0];
      if (!driver) throw new NotFoundException('Driver not registered');
      return driver;
    });
  }

  async authorizeDataSharing(
    userId: string,
    disclosureVersion: string,
  ): Promise<void> {
    if (disclosureVersion !== DATA_SHARING_DISCLOSURE_VERSION) {
      throw new BadRequestException('Unsupported disclosure version');
    }

    const result = await this.database.query(
      `UPDATE public.drivers
       SET
         data_sharing_authorized_at = CASE
           WHEN disclosure_version = $2
             AND data_sharing_revoked_at IS NULL
             AND data_sharing_authorized_at IS NOT NULL
           THEN data_sharing_authorized_at
           ELSE clock_timestamp()
         END,
         disclosure_version = $2,
         data_sharing_revoked_at = NULL
       WHERE user_id = $1 AND work_city_ibge_code IS NOT NULL`,
      [userId, disclosureVersion],
    );

    if (result.rowCount !== 1) {
      if (!(await this.findByUserId(userId))) {
        throw new NotFoundException('Driver not registered');
      }
      throw new BadRequestException('Work city is required');
    }
  }

  async revokeDataSharing(userId: string): Promise<void> {
    await this.database.query(
      `UPDATE public.drivers
       SET data_sharing_revoked_at = clock_timestamp()
       WHERE user_id = $1
         AND data_sharing_authorized_at IS NOT NULL
         AND data_sharing_revoked_at IS NULL`,
      [userId],
    );
  }

  async getDataSharingAuthorization(
    userId: string,
  ): Promise<DataSharingAuthorization | undefined> {
    const result = await this.database.query<DataSharingAuthorization>(
      `SELECT
           data_sharing_authorized_at AS "authorizedAt",
           disclosure_version AS "disclosureVersion",
           data_sharing_revoked_at AS "revokedAt"
         FROM public.drivers
         WHERE user_id = $1`,
      [userId],
    );

    return result.rows[0];
  }

  async canShareData(userId: string): Promise<boolean> {
    const result = await this.database.query<{
      allowed: boolean;
    }>(
      `SELECT EXISTS (
         SELECT 1
         FROM public.drivers
         WHERE user_id = $1
           AND data_sharing_authorized_at IS NOT NULL
           AND data_sharing_revoked_at IS NULL
           AND disclosure_version = $2
           AND work_city_ibge_code IS NOT NULL
       ) AS allowed`,
      [userId, DATA_SHARING_DISCLOSURE_VERSION],
    );

    return result.rows[0]?.allowed === true;
  }
}

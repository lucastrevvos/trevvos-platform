import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { expect, it } from 'vitest';

it('suppresses sparse or dominated groups and calculates reported-distance medians only', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const city = '4206009';
      const day = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date - 2";
      const baseline = await client.query(
        `SELECT count(*)::int AS n FROM public.collective_offers
         WHERE city_ibge_code = $1 AND (observed_at AT TIME ZONE 'America/Sao_Paulo')::date = (${day})`,
        [city],
      );
      expect(baseline.rows[0].n).toBe(0);
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const user = randomUUID();
        const driver = randomUUID();
        ids.push(driver);
        await client.query('INSERT INTO identity.users(id) VALUES ($1)', [user]);
        await client.query(
          `INSERT INTO public.drivers(id,user_id,data_sharing_authorized_at,disclosure_version)
           VALUES ($1,$2, CURRENT_TIMESTAMP - interval '7 days','1')`,
          [driver, user],
        );
      }
      async function add(driver: string, count: number, platform: string, source: string, fare = 2000) {
        await client.query(
          `INSERT INTO public.collective_offers (
             driver_id,event_id,authorization_at,disclosure_version,observed_at,platform,
             city_ibge_code,fare_cents,pickup_distance_m,trip_distance_m,
             pickup_distance_source,trip_distance_source,payload_hash
           ) SELECT $1,gen_random_uuid(),CURRENT_TIMESTAMP - interval '7 days','1',
               (((${day}) + time '12:00') AT TIME ZONE 'America/Sao_Paulo'),$2,
               $3,$4,2000,8000,$5,$5,repeat('a',64)
             FROM generate_series(1,$6::int)`,
          [driver, platform, city, fare, source, count],
        );
      }
      async function read() {
        return (await client.query(
          `SELECT platform,driver_count::int,offer_count::int,
             median_fare_brl::text,reported_distance_offer_count::int,
             median_brl_per_km::text,median_pickup_share_pct::text
           FROM public.collective_market_daily WHERE city_ibge_code = $1 AND local_day = (${day})
           ORDER BY platform`,
          [city],
        )).rows;
      }
      await add(ids[0], 20, 'UBER', 'reported');
      expect(await read()).toEqual([]);
      // Five drivers, but the first still supplies more than 40%.
      for (const id of ids.slice(1)) await add(id, 4, 'UBER', 'reported');
      expect(await read()).toEqual([]);
      await client.query("DELETE FROM public.collective_offers WHERE driver_id = $1 AND platform = 'UBER'", [ids[0]]);
      await add(ids[0], 4, 'UBER', 'reported');
      expect(await read()).toEqual([{
        platform: 'UBER', driver_count: 5, offer_count: 20, median_fare_brl: '20.00',
        reported_distance_offer_count: 20, median_brl_per_km: '2.00', median_pickup_share_pct: '20.0',
      }]);
      // A valid overall group must not expose its sparse reported-distance subset.
      for (const id of ids) await add(id, 4, '99', 'estimated', 1000);
      await add(ids[0], 1, '99', 'reported', 1000);
      expect((await read())[0]).toEqual({
        platform: '99', driver_count: 5, offer_count: 21, median_fare_brl: '10.00',
        reported_distance_offer_count: null, median_brl_per_km: null, median_pickup_share_pct: null,
      });
      // Estimated legs do not change the reported-only rate.
      for (const id of ids) await add(id, 1, 'UBER', 'estimated', 100000);
      expect((await read())[1]).toMatchObject({
        offer_count: 25, reported_distance_offer_count: 20,
        median_brl_per_km: '2.00', median_pickup_share_pct: '20.0',
      });
    } finally {
      try { await client.query('ROLLBACK'); } finally { client.release(); }
    }
  } finally {
    await pool.end();
  }
});

import { Test } from '@nestjs/testing';
import { expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';

it('closes only completed months with at least twenty distinct participating drivers per cell', async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  const db = app.get(DatabaseService);
  const rollback = new Error('rollback test fixtures');
  try {
    await expect(
      db.transaction(async (client) => {
        await client.query(`WITH u AS (
        INSERT INTO identity.users(id) SELECT gen_random_uuid() FROM generate_series(1,21) RETURNING id
      ), d AS (
        INSERT INTO public.drivers(user_id) SELECT id FROM u RETURNING id
      ), s AS (
        INSERT INTO public.driver_record_streams(driver_id,stream_id,disclosure_version,authorized_at,market_since,market_version)
        SELECT id,gen_random_uuid(),'1','2001-01-01','2001-01-01',1 FROM d RETURNING driver_id,stream_id
      )
      INSERT INTO public.driver_records(driver_id,stream_id,record_key,kind,occurred_at,amount_cents,details,market_city)
      SELECT driver_id,stream_id,lpad(n::text,64,'0'),'RIDE','2001-01-15',2500,
             jsonb_build_object('platform',case when n=1 then 'UBER' else 'NINETY_NINE' end),'4205407'
      FROM (SELECT *,row_number() OVER () AS rank FROM s) x CROSS JOIN generate_series(1,3) n
      WHERE (n=1 AND rank<=20) OR (n>1 AND rank<=19)`);
        await client.query(
          "SELECT public.close_record_market_month('2001-01-01')",
        );
        const result = await client.query(
          "SELECT platform,median_driver_fare_brl::int AS fare FROM public.record_market_monthly WHERE month_start='2001-01-01'",
        );
        expect(result.rows).toEqual([{ platform: 'UBER', fare: 25 }]);
        await client.query('SAVEPOINT repeat_close');
        await expect(
          client.query("SELECT public.close_record_market_month('2001-01-01')"),
        ).rejects.toMatchObject({ code: '23505' });
        await client.query('ROLLBACK TO SAVEPOINT repeat_close');
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  } finally {
    await app.close();
  }
});

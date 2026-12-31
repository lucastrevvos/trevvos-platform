import type { PoolClient } from 'pg';
export async function syncMetrics(db: PoolClient, id: string | null) {
  return (
    await db.query(
      `SELECT
    count(DISTINCT driver_id) FILTER (WHERE NOT paused)::int AS enabled,
    count(*) FILTER (WHERE paused)::int AS paused,
    count(*) FILTER (WHERE market_since IS NOT NULL)::int AS participants,
    (SELECT count(*)::int FROM public.driver_records WHERE ($1::uuid IS NULL OR driver_id=$1)) AS records,
    (SELECT max(synced_at) FROM public.driver_records WHERE ($1::uuid IS NULL OR driver_id=$1)) AS last_synced
    FROM public.driver_record_streams
    WHERE ($1::uuid IS NULL OR driver_id=$1) AND authorized_at IS NOT NULL AND revoked_at IS NULL`,
      [id],
    )
  ).rows[0];
}
export async function financeSummary(db: PoolClient, id: string) {
  // Keep periods and fields fixed. No free text, individual trips or addresses.
  return (
    await db.query(
      `SELECT r.kind, count(*)::int AS entries,
    count(r.amount_cents)::int AS priced, sum(r.amount_cents)::text AS cents
    FROM public.driver_records r JOIN public.driver_record_streams s USING(driver_id,stream_id)
    WHERE r.driver_id=$1 AND s.authorized_at IS NOT NULL AND s.revoked_at IS NULL
    AND r.kind IN ('RIDE','PRIVATE_RIDE','FUEL','EXPENSE')
    AND r.occurred_at BETWEEN now()-interval '30 days' AND now()
    GROUP BY r.kind ORDER BY r.kind`,
      [id],
    )
  ).rows;
}

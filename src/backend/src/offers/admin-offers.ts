import type { PoolClient } from 'pg';
export async function adminOffers(db: PoolClient, id: string | null) {
  return (
    await db.query(
      `SELECT platform,count(*)::int AS total,max(received_at) AS last_received
    FROM public.collective_offers WHERE received_at>=now()-interval '7 days'
    AND ($1::uuid IS NULL OR driver_id=$1) GROUP BY platform ORDER BY total DESC,platform`,
      [id],
    )
  ).rows;
}

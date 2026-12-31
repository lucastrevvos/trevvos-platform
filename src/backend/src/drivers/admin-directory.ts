import type { PoolClient } from 'pg';
import { adminUsers } from '../identity/admin-session.js';
const directory = `SELECT d.id, d.created_at, d.work_city_ibge_code AS city,
  u.display_name AS name, u.email,
  (d.data_sharing_authorized_at IS NOT NULL AND d.data_sharing_revoked_at IS NULL) AS sharing
  FROM public.drivers d JOIN ${adminUsers} u ON u.id=d.user_id`;
export async function driverPage(
  db: PoolClient,
  search: string,
  city: string,
  page: number,
) {
  return (
    await db.query(
      `${directory}
  WHERE ($1::text='' OR strpos(lower(concat_ws(' ',u.display_name,u.email)),lower($1))>0)
  AND ($2::text='' OR d.work_city_ibge_code=$2)
  ORDER BY d.created_at DESC,d.id DESC LIMIT 21 OFFSET $3`,
      [search, city, (page - 1) * 20],
    )
  ).rows;
}
export async function driverProfile(db: PoolClient, id: string) {
  return (await db.query(`${directory} WHERE d.id=$1`, [id])).rows[0];
}
export async function driverTotals(db: PoolClient) {
  return (
    await db.query(`SELECT count(*)::int AS drivers,
    count(*) FILTER (WHERE created_at>=now()-interval '7 days')::int AS new_drivers,
    count(*) FILTER (WHERE data_sharing_authorized_at IS NOT NULL AND data_sharing_revoked_at IS NULL)::int AS sharing
    FROM public.drivers`)
  ).rows[0];
}

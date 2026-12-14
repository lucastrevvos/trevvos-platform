import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is required');
}

const pool = new Pool({
  connectionString,
  max: 2,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
});

/*for (let i = 1; i <= 5; i++) {
    const result = await pool.query('SELECT pg_backend_pid() AS pid');

    console.log({
      query: i,
      pid: result.rows[0].pid,
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount,
    });
    */
/*const result = await pool.query(
    'SELECT $1::text AS city, $2::integer AS amount',
    ["Santa Bárbara d'Oeste", 150],
  );

  console.log(result.rows);
  */
const client = await pool.connect();
let driverId;
try {
  try {
    await client.query('BEGIN');

    const result = await client.query(`
      INSERT INTO drivers DEFAULT VALUES
      RETURNING id
    `);

    driverId = result.rows[0].id;

    console.log('Driver inserted:', driverId);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }

  const verification = await pool.query(
    'SELECT id FROM drivers WHERE id = $1',
    [driverId],
  );

  console.log('Persisted rows:', verification.rowCount);
} finally {
  await pool.end();
}

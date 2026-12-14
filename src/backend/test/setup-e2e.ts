import { getSafeTestDatabaseUrl } from '../scripts/test-database-guard.mjs';

process.env.DATABASE_URL = getSafeTestDatabaseUrl();

import { loadEnvFile } from 'node:process';

loadEnvFile('.env');

const testUrl = process.env.TEST_DATABASE_URL;
const developmentUrl = process.env.DATABASE_URL;

if (!testUrl || !developmentUrl) {
  throw new Error('Database test configuration is required');
}

if (new URL(testUrl).hostname === new URL(developmentUrl).hostname) {
  throw new Error('Test database must use a separate Neon endpoint');
}

process.env.DATABASE_URL = testUrl;

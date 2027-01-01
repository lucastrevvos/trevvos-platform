// E2E profile for the disposable local database of one mission (ADR 0014).
// Run it through scripts/mission-env/cli.mjs. The Neon and CI profiles are unchanged.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import tsconfigPaths from 'vite-tsconfig-paths';
import { defineConfig } from 'vitest/config';
import { BACKEND, verifyMissionDatabase } from '../../scripts/mission-env/guard.mjs';

export default defineConfig(async () => {
  const mission = process.env.TREVVOS_MISSION;
  if (!mission) throw new Error('Set TREVVOS_MISSION through scripts/mission-env/cli.mjs e2e <mission>.');
  const conflicting = Object.keys(process.env).filter((name) => /^(PG[A-Z]|(TEST_)?DATABASE_)/.test(name));
  if (conflicting.length) throw new Error(`Remove database variables from the environment: ${conflicting.join(', ')}.`);
  // ConfigModule would read this file and could bring real credentials into the tests.
  if (existsSync(join(BACKEND, '.env'))) throw new Error('The mission profile does not run with src/backend/.env present.');

  const { url } = await verifyMissionDatabase(mission);
  return {
    plugins: [tsconfigPaths()],
    test: {
      globals: true,
      root: './',
      include: ['**/*.e2e-spec.ts'],
      env: {
        DATABASE_URL: url,
        NODE_ENV: 'test',
        PORT: '3000',
        JWT_ACCESS_SECRET: 'a'.repeat(64),
        GOOGLE_CLIENT_ID: 'mission-fixture.apps.googleusercontent.com',
        TRUST_AZURE_PROXY: 'false',
      },
      testTimeout: 30000,
      hookTimeout: 30000,
      fileParallelism: false,
    },
  };
});

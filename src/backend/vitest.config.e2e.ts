import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup-e2e.ts'],
    // Limit local Neon-backed suites to two workers (TC-003: 75/75 passed on retry).
    // CI uses vitest.config.e2e-ci.ts with a disposable PostgreSQL service.
    // Explicit Promise.all concurrency scenarios remain parallel.
    maxWorkers: 2,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

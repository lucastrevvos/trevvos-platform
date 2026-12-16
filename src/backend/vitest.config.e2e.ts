import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup-e2e.ts'],
    // Bound concurrent Nest applications and database pools; individual concurrency tests still run in parallel.
    maxWorkers: 2,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

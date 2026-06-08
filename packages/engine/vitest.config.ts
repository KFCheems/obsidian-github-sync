import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolve NodeNext-style ".js" specifiers to the ".ts" source during tests.
  resolve: {
    extensionAlias: {
      '.js': ['.ts', '.js'],
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    globals: false,
    // A single, non-isolated fork avoids tinypool worker-termination timeouts
    // seen in sandboxed / CI environments (all tests pass, but the worker pool
    // can otherwise hang on exit and force a non-zero exit code).
    pool: 'forks',
    poolOptions: { forks: { singleFork: true, isolate: false } },
    fileParallelism: false,
  },
});

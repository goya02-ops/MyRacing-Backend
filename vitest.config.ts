import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.ts'],
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      // lcov lo importa Sonar para medir la cobertura del código nuevo.
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'src/**/*.{test,spec}.ts', 'src/test/**'],
      // Gate de producción: cobertura TOTAL ≥80% (pnpm test:coverage, job
      // Coverage, solo en main). El job Tests corre test:coverage:report,
      // que mide sin exigir el umbral.
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});

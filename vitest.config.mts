import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Integration tests talk to a real Supabase project (there is no Docker-based
 * local stack in this repository by design). They read their credentials from
 * `.env.test.local` / `.env.local` and skip themselves when the credentials are
 * absent, so `npm run test:integration` never fails on a machine that has not
 * been wired to a staging project.
 */
const env = loadEnv('test', process.cwd(), '');
Object.assign(process.env, { ...env, ...process.env });

const alias = {
  '@': resolve(import.meta.dirname, './src'),
  '@tests': resolve(import.meta.dirname, './tests'),
};

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: 'unit',
          /**
           * Node by default; a test that renders opts in with
           * `// @vitest-environment jsdom` at the top of the file.
           *
           * Making jsdom the default meant loading it into every worker before
           * a single assertion ran, which is both wasteful — most unit tests
           * here are pure functions over the domain vocabulary — and fragile:
           * vitest's worker-startup timeout is a hardcoded 60s, and on a
           * machine where an antivirus scanner walks `node_modules`, importing
           * jsdom alone can exceed it and fail the whole run with a timeout
           * that looks nothing like its cause.
           */
          environment: 'node',
          globals: true,
          setupFiles: ['./tests/setup/unit.ts'],
          include: ['tests/unit/**/*.test.{ts,tsx}'],
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          environment: 'node',
          globals: true,
          include: ['tests/integration/**/*.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 30_000,
          fileParallelism: false,
        },
      },
    ],
  },
});

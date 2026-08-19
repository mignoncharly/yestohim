import { afterEach } from 'vitest';

/**
 * Unit-test environment.
 *
 * The `unit` project runs in Node by default and a rendering test opts into
 * jsdom per file (`// @vitest-environment jsdom`), so this setup has to work in
 * both. The DOM helpers are therefore loaded only when there is a DOM: pulling
 * Testing Library into a plain Node worker costs startup time for no benefit
 * and, on a slow machine, is enough to trip vitest's worker-startup timeout.
 *
 * Unmounting between rendering tests is not optional: the shell's client
 * components attach to `document` (the theme attribute, the toast region), and
 * a tree leaked from a previous test makes the next one pass or fail for the
 * wrong reason.
 */
if (typeof window !== 'undefined') {
  await import('@testing-library/jest-dom/vitest');
  const { cleanup } = await import('@testing-library/react');
  afterEach(cleanup);
}

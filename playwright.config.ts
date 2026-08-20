import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests, against a real browser and a real database.
 *
 * The SQL suites prove the policies hold and the live suites prove the API
 * behaves. Neither can tell you that the anonymity toggle on the Need form is
 * wired to the column it claims to be, or that a story you cannot read is
 * absent from the page rather than merely absent from one query. That is what
 * these are for: the seam between the UI and everything already tested.
 *
 * Deliberately not run by `npm run verify` — they need a database, a build and
 * two minutes. `npm run test:e2e` runs them on purpose.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  // Accounts are created and deleted by name inside each spec, so two workers
  // racing on the same live project is a fixture problem, not a bug worth
  // debugging twice.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100',
    locale: 'de-DE',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run start -- --port 3100',
        url: 'http://127.0.0.1:3100/de',
        reuseExistingServer: true,
        timeout: 180_000,
      },
});

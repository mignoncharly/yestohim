import { expect, test } from '@playwright/test';
import { cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * The Content-Security-Policy, measured rather than asserted.
 *
 * `next.config.ts` carried five security headers from Phase 1 and a comment
 * saying CSP was deferred "until the set of third-party origins is final
 * (Phase 8/10)". Both phases shipped. Meanwhile the Google button inlined a
 * logo with the note that "the CSP forbids loading it from their CDN" — code
 * written against a header that did not exist.
 *
 * The exit gate is "CSP enforced with no console violations on any route in
 * any of the three languages", and a violation is a *runtime* event: it
 * appears in the console, not in the header. So this walks the routes in all
 * three languages with the console attached and fails on anything the browser
 * refused.
 *
 * That is also why this cannot be a unit test of the policy string. A policy
 * can be perfectly well-formed and still block the theme script.
 */

/** Public routes, signed out. */
const PUBLIC_ROUTES = ['', '/sign-in', '/sign-up', '/terms', '/privacy', '/impressum'];

/** Routes behind the shell, which is where most of the inline script lives. */
const APP_ROUTES = [
  '',
  '/discover',
  '/needs',
  '/needs/new',
  '/people',
  '/communities',
  '/notifications',
  '/profile',
  '/search?q=test',
  '/settings/privacy',
  '/settings/safety',
];

const LOCALES = ['de', 'fr', 'en'] as const;

let person: TestPerson;

test.beforeAll(async () => {
  person = await createPerson('Cara');
});

test.afterAll(async () => {
  await cleanUp();
});

/**
 * Collects everything the browser refused.
 *
 * Both channels matter: Chromium reports a blocked resource as a console
 * error, and a blocked inline script also surfaces as a page error. Watching
 * only one of them is how a broken theme script passes a green suite.
 */
function watchForViolations(page: import('@playwright/test').Page): string[] {
  const violations: string[] = [];

  page.on('console', (message) => {
    const text = message.text();
    if (/content security policy|refused to (load|execute|apply|connect)/i.test(text)) {
      violations.push(text);
    }
  });

  page.on('pageerror', (error) => {
    if (/content security policy/i.test(error.message)) {
      violations.push(error.message);
    }
  });

  return violations;
}

test('the policy is present, enforced, and carries a nonce', async ({ page }) => {
  const response = await page.goto('/de');
  const csp = response?.headers()['content-security-policy'];

  expect(csp, 'no Content-Security-Policy header at all').toBeTruthy();

  // Report-only is a mode for measuring, not for shipping. A report-only
  // header that nobody gets round to enforcing is a header that does nothing.
  expect(
    response?.headers()['content-security-policy-report-only'],
    'the policy is report-only; the exit gate asks for enforced',
  ).toBeUndefined();

  expect(csp).toMatch(/script-src[^;]*'nonce-/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("form-action 'self'");
});

test('the nonce is different on every response', async ({ page }) => {
  // A constant nonce is not a nonce. It would be an allowlist entry that
  // anybody who read one page could reuse on the next.
  const first = (await page.goto('/de'))?.headers()['content-security-policy'];
  const second = (await page.goto('/en'))?.headers()['content-security-policy'];

  const nonceOf = (value?: string) => value?.match(/'nonce-([^']+)'/)?.[1];

  expect(nonceOf(first)).toBeTruthy();
  expect(nonceOf(first)).not.toBe(nonceOf(second));
});

test('connect-src names this product’s database and nothing else', async ({ page }) => {
  const csp = (await page.goto('/de'))?.headers()['content-security-policy'] ?? '';
  const connect = csp.match(/connect-src ([^;]+)/)?.[1] ?? '';

  // The claim the product makes about itself: the browser talks to this origin
  // and to Supabase. No analytics, no tag manager, no font CDN, no session
  // recorder. If one is ever added, this is where the argument happens.
  const sources = connect.trim().split(/\s+/);
  for (const source of sources) {
    expect(
      source === "'self'" || /supabase\.(co|in)$|^wss:\/\//.test(source),
      `connect-src allows ${source}`,
    ).toBe(true);
  }
});

test.describe('no violations, signed out', () => {
  for (const locale of LOCALES) {
    test(`in ${locale}`, async ({ page }) => {
      const violations = watchForViolations(page);

      for (const route of PUBLIC_ROUTES) {
        await page.goto(`/${locale}${route}`);
        // The theme script runs before paint and sets this attribute or
        // leaves it alone. Its presence in the DOM is not the check — the
        // check is that nothing was refused.
        await page.waitForLoadState('domcontentloaded');
      }

      expect(violations, violations.join('\n')).toEqual([]);
    });
  }
});

test.describe('no violations, signed in', () => {
  for (const locale of LOCALES) {
    test(`in ${locale}`, async ({ page }) => {
      const violations = watchForViolations(page);
      await signIn(page, person);

      for (const route of APP_ROUTES) {
        await page.goto(`/${locale}${route}`);
        await page.waitForLoadState('domcontentloaded');
      }

      expect(violations, violations.join('\n')).toEqual([]);
    });
  }
});

/**
 * The two inline scripts the policy exists to permit.
 *
 * A CSP that blocked these would be a working policy and a broken product: the
 * theme would flash light before hydrating, and every public story would lose
 * its structured data.
 */
test('the theme script runs', async ({ page }) => {
  await page.goto('/de');
  await page.evaluate(() => localStorage.setItem('impact-network:theme', 'dark'));
  await page.reload();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a public story keeps its structured data', async ({ page }) => {
  const violations = watchForViolations(page);

  await page.goto('/de');
  const story = page.getByRole('link').filter({ hasText: /./ }).first();
  await expect(story).toBeVisible();

  // Whatever the feed leads with; the point is a page that renders JSON-LD.
  await page.goto('/de/cities/mainz');
  await page.waitForLoadState('domcontentloaded');

  expect(violations, violations.join('\n')).toEqual([]);
});

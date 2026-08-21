import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * The accessibility pass.
 *
 * Phase 20 calls this "verification rather than construction", and it is: the
 * foundations went in early and are unusually good for a product this young —
 * a skip link, `:focus-visible` everywhere, reduced-motion honoured,
 * `role="alert"` on form errors, `aria-live` on the toast region, labels wired
 * through one `Field` component so `aria-describedby` cannot be forgotten.
 *
 * What an automated run can and cannot say is worth being honest about. axe
 * catches perhaps a third of what matters: contrast, missing names, broken
 * landmark structure, form controls with no label. It cannot tell you whether
 * the reading order makes sense, whether a screen reader announces a
 * publication as a publication, or whether somebody using a switch device can
 * finish a request. Those need a person, and this file is not a substitute for
 * one — it is the floor.
 *
 * The rules are WCAG 2.1 A and AA. Two things this product does are worth
 * naming because a naive run flags them and should not: the chip inputs are
 * `sr-only` checkboxes inside labels, which is correct and deliberate, and the
 * skeletons are `aria-hidden` with a single live region beside them.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

let person: TestPerson;

test.beforeAll(async () => {
  person = await createPerson('Ada');
});

test.afterAll(async () => {
  await cleanUp();
});

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();

  // The failure message is the whole value of this test. A bare count tells
  // whoever broke it nothing; the rule id, the impact and the selector tell
  // them where to look.
  const summary = results.violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n` +
        violation.nodes.map((node) => `    ${node.target.join(' ')}`).join('\n'),
    )
    .join('\n\n');

  expect(results.violations, summary).toEqual([]);
}

test.describe('signed out', () => {
  for (const route of ['/de', '/de/sign-in', '/de/sign-up', '/de/privacy', '/de/impressum']) {
    test(route, async ({ page }) => {
      await page.goto(route);
      await scan(page);
    });
  }
});

test.describe('signed in', () => {
  for (const route of [
    '/de',
    '/de/discover',
    '/de/needs',
    '/de/needs/new',
    '/de/people',
    '/de/communities',
    '/de/notifications',
    '/de/notifications/preferences',
    '/de/profile',
    '/de/settings/privacy',
    '/de/search?q=test',
  ]) {
    test(route, async ({ page }) => {
      await signIn(page, person);
      await page.goto(route);
      await scan(page);
    });
  }
});

/**
 * The other two languages, on the densest screen.
 *
 * German compounds are long and French runs about twenty per cent longer than
 * English, so a label that fits in one language can overflow its control in
 * another — and an overflowing label is a contrast failure the moment it sits
 * on top of something else.
 */
test.describe('the other languages', () => {
  for (const locale of ['fr', 'en']) {
    test(`${locale} on the request form`, async ({ page }) => {
      await signIn(page, person);
      await page.goto(`/${locale}/needs/new`);
      await scan(page);
    });
  }
});

/**
 * The things a rules engine cannot check, checked by hand.
 *
 * Each of these is a specific claim the product makes about itself somewhere
 * in a comment, and a comment is not a test.
 */
test.describe('claims the foundations make', () => {
  test('the skip link is the first thing keyboard focus reaches', async ({ page }) => {
    await signIn(page, person);
    await page.goto('/de');
    await page.keyboard.press('Tab');

    const focused = page.locator(':focus');
    await expect(focused).toHaveAttribute('href', '#main');
    await expect(focused).toBeVisible();
  });

  test('and it goes somewhere', async ({ page }) => {
    await signIn(page, person);
    await page.goto('/de');
    await expect(page.locator('#main')).toHaveCount(1);
  });

  test('a failed submission is announced, not merely coloured', async ({ page }) => {
    await page.goto('/de/sign-in');
    await page.getByLabel('E-Mail', { exact: true }).fill('nobody@example.com');
    await page.getByLabel('Passwort', { exact: true }).fill('wrong password entirely');
    await page.getByRole('button', { name: 'Anmelden' }).click();

    // `role="alert"` is what makes a screen reader hear a failure without
    // going looking for it. Colour alone would be a WCAG 1.4.1 failure and,
    // more to the point, would leave somebody stuck on a form that looks fine.
    const alert = page.getByRole('alert').filter({ hasText: /./ });
    await expect(alert.first()).toBeVisible({ timeout: 20_000 });
  });

  test('every page has exactly one h1', async ({ page }) => {
    await signIn(page, person);

    for (const route of ['/de', '/de/needs', '/de/profile', '/de/communities']) {
      await page.goto(route);
      await expect(page.locator('h1'), route).toHaveCount(1);
    }
  });

  test('the language of the document matches the URL', async ({ page }) => {
    for (const locale of ['de', 'fr', 'en']) {
      await page.goto(`/${locale}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
    }
  });
});

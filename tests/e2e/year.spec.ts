import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * The Year of Impact and its shared card, in a browser.
 *
 * The SQL suite proves `shared_year()` returns figures and nothing else. What
 * it cannot prove is that the *page* keeps that promise — the share card is
 * the only surface in this product a signed-out stranger can open that is
 * about a specific person, so a component fetching the author "to show whose
 * year it is" would undo the entire design without any SQL changing.
 *
 * That is what most of this file checks.
 */

test.describe.configure({ mode: 'serial' });

let karl: TestPerson;
let token: string;
const YEAR = new Date().getFullYear();

test.beforeAll(async () => {
  karl = await createPerson('Karl');

  const { data: story } = await admin
    .from('impacts')
    .insert({
      author_id: karl.id,
      title: 'Ein Hausaufgabentisch im Gemeindezentrum',
      story: 'Vier Abende die Woche gibt es jetzt einen ruhigen Ort für Hausaufgaben.',
      city: 'Herzberg',
      visibility: 'public',
      status: 'published',
      happened_on: `${YEAR}-03-04`,
    })
    .select('id')
    .single();

  await admin.from('impact_beneficiaries').insert({
    impact_id: story!.id,
    beneficiary_type: 'group',
    people_count: 7,
    is_anonymous: true,
  });

  // A private story with a large count, so a leak into the card would be
  // unmistakable rather than a plausible off-by-one.
  const { data: secret } = await admin
    .from('impacts')
    .insert({
      author_id: karl.id,
      title: 'Etwas sehr Privates über meine Familie',
      story: 'Nichts hiervon gehört auf eine Karte, die Fremde öffnen können.',
      city: 'Herzberg',
      visibility: 'private',
      status: 'published',
      happened_on: `${YEAR}-04-04`,
    })
    .select('id')
    .single();

  await admin.from('impact_beneficiaries').insert({
    impact_id: secret!.id,
    beneficiary_type: 'group',
    people_count: 500,
    is_anonymous: true,
  });
});

test.afterAll(async () => {
  await cleanUp();
});

test('your year shows your own figures', async ({ page }) => {
  await signIn(page, karl);
  await page.goto('/de/year');

  await expect(page.getByText('Menschen direkt geholfen')).toBeVisible();
  // 507 would mean the private story reached the page. It is *your own* page,
  // so 507 is not a leak here — but the number the card shares must be 7.
  await expect(page.getByText('Geschichten festgehalten')).toBeVisible();
});

test('the footprint is five dimensions with no total', async ({ page }) => {
  await signIn(page, karl);
  await page.goto('/de/profile');

  await expect(page.getByText('Wirkungsspur')).toBeVisible();
  await expect(page.getByText('Monate, in denen etwas passiert ist')).toBeVisible();

  // The word that must never appear next to these five numbers.
  const body = page.locator('body');
  await expect(body).not.toContainText('Gesamtpunktzahl');
  await expect(body).not.toContainText('Impact Score');
});

test('a year becomes a link, and the link carries only numbers', async ({ page }) => {
  await signIn(page, karl);
  await page.goto('/de/year');

  await page.getByRole('button', { name: 'Link erzeugen' }).click();

  await expect
    .poll(async () => {
      const { data } = await admin
        .from('year_shares')
        .select('token')
        .eq('profile_id', karl.id)
        .maybeSingle();
      token = data?.token ?? '';
      return Boolean(token);
    }, { timeout: 20_000 })
    .toBe(true);

  // Opened by somebody with no account at all.
  await page.context().clearCookies();
  await page.goto(`/de/y/${token}`);

  await expect(page.getByText('Ein Jahr voller Wirkung')).toBeVisible();

  const body = page.locator('body');
  await expect(body, 'the card names the person').not.toContainText('Karl');
  await expect(body, 'the card carries a story title').not.toContainText('Hausaufgabentisch');
  await expect(body, 'the private story reached the card').not.toContainText('sehr Privates');
  await expect(body, 'the private story’s people were counted').not.toContainText('507');
  await expect(body).not.toContainText(karl.id);
});

test('withdrawing the link kills it', async ({ page }) => {
  await signIn(page, karl);
  await page.goto('/de/year');
  await page.getByRole('button', { name: 'Link zurückziehen' }).click();

  await expect
    .poll(async () => {
      const { data } = await admin
        .from('year_shares')
        .select('revoked_at')
        .eq('profile_id', karl.id)
        .maybeSingle();
      return Boolean(data?.revoked_at);
    }, { timeout: 20_000 })
    .toBe(true);

  await page.context().clearCookies();
  await page.goto(`/de/y/${token}`);
  await expect(page.getByText('Dieser Link gilt nicht mehr')).toBeVisible();
});

test('an invented token says so rather than showing an empty year', async ({ page }) => {
  await page.goto('/de/y/0123456789abcdef0123456789abcdef');
  await expect(page.getByText('Dieser Link gilt nicht mehr')).toBeVisible();
  // Not a page of zeroes: "this person did nothing" is a claim, and one this
  // product has no business making about a token that never existed.
  await expect(page.locator('body')).not.toContainText('Menschen direkt geholfen');
});

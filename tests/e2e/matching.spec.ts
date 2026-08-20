import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * Matching, through the browser.
 *
 * The SQL suite already proves the matcher cannot surface what RLS hides. What
 * it cannot prove is that the *page* keeps the promise the function makes:
 * that a recommendation of an anonymous request names nobody, and that the
 * reasons rendered next to it are about the reader.
 *
 * A leak here would not be a policy failure. It would be one component
 * fetching the author alongside the match "to show an avatar", which is
 * exactly how this feature goes wrong in every product that has it.
 */

test.describe.configure({ mode: 'serial' });

let asker: TestPerson;
let helper: TestPerson;
let needId: string;

test.beforeAll(async () => {
  asker = await createPerson('Fragerin', { city: 'Mainz' });
  helper = await createPerson('Helferin', { city: 'Mainz' });

  await admin
    .from('profiles')
    .update({ region: 'Rheinland-Pfalz' })
    .in('id', [asker.id, helper.id]);

  const { data: education } = await admin
    .from('impact_categories')
    .select('id')
    .eq('slug', 'education')
    .single();

  await admin.from('profile_languages').insert([
    { profile_id: helper.id, language_code: 'de' },
    { profile_id: helper.id, language_code: 'tr' },
  ]);
  await admin
    .from('profile_help_interests')
    .insert({ profile_id: helper.id, category_id: education!.id });

  const { data: need } = await admin
    .from('needs')
    .insert({
      author_id: asker.id,
      title: 'Hilfe beim Schulanmeldeformular',
      description: 'Ich weiß nicht, welches Formular zuerst eingereicht werden muss.',
      category_id: education!.id,
      city: 'Mainz',
      region: 'Rheinland-Pfalz',
      country_code: 'DE',
      language_codes: ['de', 'tr'],
      visibility: 'public',
      is_anonymous: true,
    })
    .select('id')
    .single();
  needId = need!.id;
});

test.afterAll(async () => {
  await cleanUp();
});

test('a matching request is recommended, with reasons about the reader', async ({ page }) => {
  await signIn(page, helper);
  await page.goto('/de/needs');

  await expect(page.getByText('Hier könntest du helfen')).toBeVisible();
  await expect(page.getByText('Hilfe beim Schulanmeldeformular').first()).toBeVisible();

  // The reasons are the viewer's own facts.
  await expect(page.getByText('Du sprichst diese Sprache')).toBeVisible();
  await expect(page.getByText('Du hilfst gern in diesem Bereich')).toBeVisible();
});

test('the anonymous requester is named nowhere on the page', async ({ page }) => {
  await signIn(page, helper);
  await page.goto('/de/needs');

  const body = page.locator('body');
  await expect(body).not.toContainText('Fragerin');
  await expect(body).not.toContainText(asker.id);
});

test('dismissing removes it and tells the requester nothing', async ({ page }) => {
  await signIn(page, helper);
  await page.goto('/de/needs');

  await page.getByRole('button', { name: 'Nicht für mich' }).first().click();
  await expect(page.getByText('Hier könntest du helfen')).toHaveCount(0);

  // The requester's own page says nothing about having been passed over.
  await page.context().clearCookies();
  await signIn(page, asker);
  await page.goto('/de/needs');
  await expect(page.locator('body')).not.toContainText('Helferin');
});

test('turning matching off stops suggestions without losing access', async ({ page }) => {
  await admin.from('need_match_dismissals').delete().eq('profile_id', helper.id);

  await signIn(page, helper);
  await page.goto('/de/settings/privacy');

  const toggle = page.getByLabel('Zeig mir passende Anfragen');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.getByRole('button', { name: 'Vorschläge für dich' }).click();

  await expect
    .poll(async () => {
      const { data } = await admin
        .from('profiles')
        .select('matching_enabled')
        .eq('id', helper.id)
        .single();
      return data?.matching_enabled;
    }, { timeout: 15_000 })
    .toBe(false);

  await page.goto('/de/needs');
  await expect(page.getByText('Hier könntest du helfen')).toHaveCount(0);

  // Still browsable. The switch costs suggestions and nothing else — the whole
  // reason it can default to on.
  await expect(page.getByText('Hilfe beim Schulanmeldeformular').first()).toBeVisible();
});

test('an offer from a recommendation is recorded as one', async ({ page }) => {
  await admin.from('profiles').update({ matching_enabled: true }).eq('id', helper.id);

  await signIn(page, helper);
  await page.goto(`/de/needs/${needId}?from=match`);

  await page
    .getByLabel('Sag etwas dazu, wenn du magst')
    .fill('Ich habe das letztes Jahr gemacht und habe noch meine Notizen.');
  await page.getByRole('button', { name: 'Ich kann helfen' }).click();

  await expect
    .poll(async () => {
      const { data } = await admin
        .from('help_offers')
        .select('from_match')
        .eq('helper_id', helper.id)
        .maybeSingle();
      return data?.from_match;
    }, { timeout: 20_000 })
    .toBe(true);
});

test('an offer made by browsing is not', async ({ page }) => {
  await admin.from('help_offers').delete().eq('helper_id', helper.id);

  await signIn(page, helper);
  await page.goto(`/de/needs/${needId}`);

  await page.getByRole('button', { name: 'Ich kann helfen' }).click();

  await expect
    .poll(async () => {
      const { data } = await admin
        .from('help_offers')
        .select('from_match')
        .eq('helper_id', helper.id)
        .maybeSingle();
      return data?.from_match;
    }, { timeout: 20_000 })
    .toBe(false);
});

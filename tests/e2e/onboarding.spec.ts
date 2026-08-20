import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * The path a stranger takes, walked once with no help from the service role.
 *
 * This is the spec the suite did not have, and its absence is why Phase 16
 * found six defects behind a green run. Every fixture account in every other
 * file arrives with `age_confirmed_at` and `onboarding_completed_at` already
 * written by an admin client — a shortcut that is right for the specs *about*
 * something else, and that meant the one path every real person walks was the
 * only one nobody walked.
 *
 * What it covers, in the order somebody meets it:
 *
 *   sign-up form → onboarding, all five steps → publish something public
 *
 * The account here is `raw`: nothing about it has been pre-granted.
 */

test.describe.configure({ mode: 'serial' });

let newcomer: TestPerson;

test.beforeAll(async () => {
  newcomer = await createPerson('Nadia', { raw: true });
});

test.afterAll(async () => {
  await cleanUp();
});

test('a new account is sent to onboarding rather than into the product', async ({ page }) => {
  await signIn(page, newcomer);
  await page.goto('/de/profile');

  await expect(page).toHaveURL(/\/de\/onboarding/);
  await expect(page.getByRole('heading', { name: 'Was ist dir wichtig?' })).toBeVisible();
});

test('the five steps can be walked to the end', async ({ page }) => {
  await signIn(page, newcomer);
  await page.goto('/de/onboarding');

  // Step 1 — what matters to you. Chosen, not skipped, because the interests
  // are what the feed ranks on and a blank profile would hide a broken write.
  await expect(page.getByText('Schritt 1 von 5')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Bildung' }).check({ force: true });
  await page.getByRole('button', { name: 'Weiter' }).click();

  // Step 2 — how you would like to contribute.
  await expect(page.getByRole('heading', { name: 'Wie möchtest du dich einbringen?' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Wissen teilen' }).check({ force: true });
  await page.getByRole('button', { name: 'Weiter' }).click();

  // Step 3 — what help you could use. The product's central claim is that this
  // question is as ordinary as the last one, so it is answered here too.
  await expect(
    page.getByRole('heading', { name: 'Wobei könntest du Hilfe gebrauchen?' }),
  ).toBeVisible();
  await page.getByRole('checkbox', { name: 'Integration' }).check({ force: true });
  await page.getByRole('button', { name: 'Weiter' }).click();

  // Step 4 — who you are.
  await expect(page.getByRole('heading', { name: 'Ein wenig über dich' })).toBeVisible();
  // "Name", not "Dein Name" — the onboarding step reads `profile.fields`,
  // while the sign-up form reads `auth.fields`. Two labels, two namespaces.
  await page.getByLabel('Name', { exact: true }).fill('Nadia');
  await page.getByLabel('Stadt').fill('Mainz');
  await page.getByRole('button', { name: 'Fertig' }).click();

  // Step 5 — the age floor. This step did not exist until Phase 16, which is
  // why `guard_age_attestation` refused every public publish by every real
  // account for three phases.
  await expect(page.getByRole('heading', { name: 'Eine letzte Frage' })).toBeVisible();
  await expect(page.getByText('Schritt 5 von 5')).toBeVisible();
  await page.getByRole('checkbox', { name: /16 (Jahre )?oder älter/ }).check({ force: true });
  await page.getByRole('button', { name: 'Fertig' }).click();

  await expect(page).not.toHaveURL(/onboarding/, { timeout: 20_000 });

  // The claim, checked in the rows rather than on the screen.
  const { data } = await admin
    .from('profiles')
    .select('display_name, city, onboarding_completed_at, age_confirmed_at')
    .eq('id', newcomer.id)
    .single();

  expect(data?.onboarding_completed_at, 'onboarding did not finish').toBeTruthy();
  expect(data?.age_confirmed_at, 'the attestation never reached the column').toBeTruthy();
  expect(data?.display_name).toBe('Nadia');
  expect(data?.city).toBe('Mainz');

  const { count: interests } = await admin
    .from('profile_interests')
    .select('profile_id', { count: 'exact', head: true })
    .eq('profile_id', newcomer.id);
  expect(interests, 'the first step saved nothing').toBeGreaterThan(0);
});

test('and then a public request can actually be published', async ({ page }) => {
  // The whole point. Before Phase 16 this is where a real newcomer stopped,
  // with "Wir konnten das nicht speichern" and nowhere to go.
  await signIn(page, newcomer);
  await page.goto('/de/needs/new');

  await page.getByLabel('Wobei brauchst du Hilfe?').fill('Jemand, der mit mir ein Formular liest');
  await page
    .getByLabel('Erzähl etwas mehr')
    .fill('Zwei Seiten Amtsdeutsch und ich möchte ein zweites Paar Augen darauf.');
  await page.getByLabel('Stadt').fill('Mainz');

  await page.getByRole('button', { name: 'Anfrage veröffentlichen' }).click();

  await expect(page).toHaveURL(/\/de\/needs\/[0-9a-f-]{36}/, { timeout: 20_000 });

  const { data } = await admin
    .from('needs')
    .select('visibility, status')
    .eq('author_id', newcomer.id)
    .single();
  expect(data?.visibility).toBe('public');
  expect(data?.status).toBe('open');
});

/**
 * The other half of the age floor, from the direction somebody meets it when
 * they chose not to answer during onboarding.
 *
 * The refusal is correct. What Phase 16 fixed is that it now says what is
 * wrong and where to fix it, instead of "we could not save that".
 */
test('an unattested account is told what is missing and where to fix it', async ({ page }) => {
  const unattested = await createPerson('Ola', { raw: true });

  // Onboarding done, age deliberately left unanswered — exactly what the
  // fifth step allows.
  await admin
    .from('profiles')
    .update({ onboarding_completed_at: new Date().toISOString(), display_name: 'Ola' })
    .eq('id', unattested.id);

  await signIn(page, unattested);
  await page.goto('/de/needs/new');

  await page.getByLabel('Wobei brauchst du Hilfe?').fill('Eine Anfrage ohne Altersbestätigung');
  await page
    .getByLabel('Erzähl etwas mehr')
    .fill('Sie sollte abgelehnt werden, und zwar mit einer Erklärung.');
  await page.getByLabel('Stadt').fill('Mainz');
  await page.getByRole('button', { name: 'Anfrage veröffentlichen' }).click();

  // Next's route announcer is also `role="alert"` and always present, so the
  // form message has to be picked out by the thing that makes it useful: the
  // way out of the error it carries.
  const alert = page
    .getByRole('alert')
    .filter({ has: page.getByRole('link', { name: 'Alter bestätigen' }) });
  await expect(alert).toBeVisible({ timeout: 20_000 });
  await expect(alert).toContainText('16');

  // Not a generic failure. The old message said only that something could not
  // be saved, which is what made this a dead end.
  await expect(alert).not.toContainText('Wir konnten');

  // And the link goes somewhere that resolves it.
  await alert.getByRole('link', { name: 'Alter bestätigen' }).click();
  await expect(page).toHaveURL(/\/de\/settings\/privacy/);
  await page.getByRole('checkbox', { name: /16 (Jahre )?oder älter/ }).check({ force: true });
  await page.getByRole('button', { name: 'Bestätigen' }).click();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('profiles')
          .select('age_confirmed_at')
          .eq('id', unattested.id)
          .single();
        return Boolean(data?.age_confirmed_at);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
});

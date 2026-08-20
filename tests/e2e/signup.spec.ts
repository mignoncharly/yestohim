import { expect, test } from '@playwright/test';
import { admin, PASSWORD } from './fixtures';

/**
 * The sign-up form.
 *
 * Every other spec creates its accounts with the service role, because a real
 * sign-up sends a confirmation email and a suite that waits for mail fails for
 * reasons that have nothing to do with the product. That shortcut is right —
 * and it meant the first screen anybody sees had no test at all.
 *
 * So this covers the form itself, and stops where the email would be sent.
 *
 * One caveat is written into the middle test rather than hidden. Creating an
 * account through the form makes the provider send mail, and a Supabase
 * project's default SMTP allowance is a handful of messages an hour. When that
 * runs out the test skips and says so, which is the honest report: the failure
 * is real, it is just not the product's. Everything that does not depend on
 * outbound mail is asserted unconditionally.
 */

const created: string[] = [];

/** The wording that means the provider, not the product, said no. */
const RATE_LIMITED = 'Das Konto konnte gerade nicht angelegt werden';

test.afterAll(async () => {
  for (const id of created) {
    await admin.auth.admin.deleteUser(id).catch(() => undefined);
  }
  await admin.from('beta_invitations').delete().like('email', 'e2e-signup-%@example.com');
});

async function findUser(email: string) {
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  return data?.users.find((user) => user.email === email);
}

async function fillSignUp(
  page: import('@playwright/test').Page,
  { name, email }: { name: string; email: string },
) {
  await page.goto('/de/sign-up');
  await page.getByLabel('Dein Name').fill(name);
  await page.getByLabel('E-Mail', { exact: true }).fill(email);
  await page.getByLabel('Passwort', { exact: true }).fill(PASSWORD);
}

test('the terms box is enforced by the server, not by the browser', async ({ page }) => {
  await fillSignUp(page, { name: 'Tariq', email: `e2e-signup-${Date.now()}@example.com` });

  // The box is unticked by default — a pre-ticked consent box is not consent —
  // and the form carries `noValidate`, so what refuses this is the action.
  await page.getByRole('button', { name: 'Konto anlegen' }).click();

  await expect(page.getByRole('alert').first()).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/de\/sign-up/);
  await expect(page.getByText('Schau in dein Postfach')).toHaveCount(0);
});

test('a real sign-up creates an account with nothing granted', async ({ page }) => {
  const email = `e2e-signup-${Date.now()}@example.com`;

  // The closed beta gates the product, not the form: anybody may sign up, and
  // an uninvited account lands on the waiting list afterwards. That is
  // privacy.spec's claim; this one only needs the account to exist.
  await admin.from('beta_invitations').insert({ email });

  await fillSignUp(page, { name: 'Tariq', email });
  await page.getByRole('checkbox').check({ force: true });
  await page.getByRole('button', { name: 'Konto anlegen' }).click();

  const inbox = page.getByText('Schau in dein Postfach');
  const refused = page.getByText(RATE_LIMITED);
  await expect(inbox.or(refused).first()).toBeVisible({ timeout: 30_000 });

  test.skip(
    await refused.isVisible(),
    'The auth provider refused to send another confirmation email. This is an ' +
      'SMTP allowance, not a product failure — rerun later or point the suite at ' +
      'a project with its own mail provider.',
  );

  // The form is replaced by the message rather than left sitting there
  // inviting a second submission.
  await expect(page.getByLabel('Passwort', { exact: true })).toHaveCount(0);

  const user = await findUser(email);
  expect(user, 'the sign-up form did not create an account').toBeDefined();
  if (user) created.push(user.id);

  // The name typed into the form is what the profile trigger reads.
  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('profiles')
          .select('display_name')
          .eq('id', user!.id)
          .maybeSingle();
        return data?.display_name;
      },
      { timeout: 20_000 },
    )
    .toBe('Tariq');

  // And nothing was granted on the way in. The account arrives unattested and
  // un-onboarded, which is exactly what `onboarding.spec.ts` then walks.
  const { data: profile } = await admin
    .from('profiles')
    .select('age_confirmed_at, onboarding_completed_at')
    .eq('id', user!.id)
    .single();
  expect(profile?.age_confirmed_at).toBeNull();
  expect(profile?.onboarding_completed_at).toBeNull();
});

/**
 * No account enumeration.
 *
 * On a platform where having an account can mean somebody asked for help with
 * their immigration status or their health, a form that answers "this address
 * is taken" is a disclosure about a real person to anybody who can type. This
 * is deterministic in a way the test above is not: an address that already
 * exists produces no outbound mail, so no allowance is involved.
 */
test('signing up with an address that already exists says the same thing', async ({ page }) => {
  const email = `e2e-signup-dup-${Date.now()}@example.com`;

  const { data: first } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: 'Already' },
  });
  if (first?.user) created.push(first.user.id);

  await fillSignUp(page, { name: 'Somebody Else', email });
  await page.getByRole('checkbox').check({ force: true });
  await page.getByRole('button', { name: 'Konto anlegen' }).click();

  await expect(page.getByText('Schau in dein Postfach')).toBeVisible({ timeout: 30_000 });

  // `innerText` rather than `textContent`: the latter includes the RSC payload
  // in a <script> tag, where the word "existiert" appears in framework noise
  // and has nothing to do with what anybody reads.
  const visible = await page.locator('body').innerText();
  expect(visible).not.toMatch(/bereits|schon vergeben|existiert|registriert/i);

  // And the existing account was not touched — no overwritten display name,
  // which would be its own small disclosure the next time they signed in.
  const { data: profile } = await admin
    .from('profiles')
    .select('display_name')
    .eq('id', first!.user!.id)
    .single();
  expect(profile?.display_name).toBe('Already');
});

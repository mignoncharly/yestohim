import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * Founding a community, and joining one.
 *
 * The policy suites prove membership is enforced and the live suites prove the
 * API behaves. Neither can tell you that the join-policy dropdown is wired to
 * the column it names — that picking "request to join" produces a `pending`
 * membership rather than an active one, and that the person who asked cannot
 * see anything until somebody says yes.
 *
 * That last part is the reason this is worth a browser test at all. "Pending"
 * that renders as "member" would be a privacy failure wearing the clothes of a
 * cosmetic one.
 */

test.describe.configure({ mode: 'serial' });

let founder: TestPerson;
let joiner: TestPerson;
let slug: string;

test.beforeAll(async () => {
  founder = await createPerson('Frieda');
  joiner = await createPerson('Jonas');
  slug = `e2e-nachbarn-${Date.now()}`;
});

test.afterAll(async () => {
  await admin.from('communities').delete().eq('slug', slug);
  await cleanUp();
});

test('a community is created from the form and its founder runs it', async ({ page }) => {
  await signIn(page, founder);
  await page.goto('/de/communities/new');

  await page.getByLabel('Name', { exact: true }).fill('Nachbarn in Mainz');
  await page.getByLabel('Webadresse').fill(slug);
  await page
    .getByLabel('Wofür ist diese Gemeinschaft da?')
    .fill('Eine Straße, auf der Leute einander ohnehin schon aushelfen.');
  await page.getByLabel('Stadt').fill('Mainz');

  // "Request to join", so the next test has something to approve.
  await page.getByLabel('Wie man beitritt').selectOption('request');

  await page.getByRole('button', { name: 'Gemeinschaft anlegen' }).click();

  await expect(page).toHaveURL(new RegExp(`/de/communities/${slug}`), { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Nachbarn in Mainz' })).toBeVisible();

  // The claims, checked in the rows rather than on the screen.
  const { data } = await admin
    .from('communities')
    .select('id, created_by, join_policy, visibility, city')
    .eq('slug', slug)
    .single();

  expect(data?.created_by, 'the founder is not recorded').toBe(founder.id);
  expect(data?.join_policy, 'the join-policy dropdown did not reach the column').toBe('request');
  expect(data?.visibility).toBe('public');
  expect(data?.city).toBe('Mainz');

  // Founding a community makes you its admin. A group with no one able to
  // approve a request is a group nobody can join.
  const { data: membership } = await admin
    .from('community_members')
    .select('role, state')
    .eq('community_id', data!.id)
    .eq('profile_id', founder.id)
    .single();

  expect(membership?.role).toBe('admin');
  expect(membership?.state).toBe('active');
});

test('asking to join produces a request, not a membership', async ({ page }) => {
  await signIn(page, joiner);
  await page.goto(`/de/communities/${slug}`);

  await page.getByRole('button', { name: 'Beitritt anfragen' }).click();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('community_members')
          .select('state')
          .eq('profile_id', joiner.id)
          .maybeSingle();
        return data?.state;
      },
      { timeout: 20_000 },
    )
    .toBe('pending');

  // And the screen says so rather than welcoming them in.
  await expect(page.getByText('Wartet auf Freigabe')).toBeVisible();
});

test('a pending member sees the community as an outsider does', async ({ page }) => {
  // The point of `pending`. Somebody who has asked has not been let in, and
  // the member list is the part of a community that is worth protecting.
  await signIn(page, joiner);
  await page.goto(`/de/communities/${slug}`);

  await expect(page.getByText('Frieda')).toHaveCount(0);
});

test('the founder approves, and only then is the person a member', async ({ page }) => {
  await signIn(page, founder);
  await page.goto(`/de/communities/${slug}`);

  // The avatar renders the name twice — once for screen readers, once beside
  // it — so the pending list is asserted by count rather than by visibility.
  await expect(page.getByText('Jonas').first()).toBeVisible();
  await page.getByRole('button', { name: 'Freigeben' }).click();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('community_members')
          .select('state')
          .eq('profile_id', joiner.id)
          .maybeSingle();
        return data?.state;
      },
      { timeout: 20_000 },
    )
    .toBe('active');
});

test('and can then leave again', async ({ page }) => {
  await signIn(page, joiner);
  await page.goto(`/de/communities/${slug}`);

  await expect(page.getByRole('button', { name: 'Verlassen' })).toBeVisible();
  await page.getByRole('button', { name: 'Verlassen' }).click();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('community_members')
          .select('state')
          .eq('profile_id', joiner.id)
          .maybeSingle();
        return data?.state;
      },
      { timeout: 20_000 },
    )
    .toBe('left');
});

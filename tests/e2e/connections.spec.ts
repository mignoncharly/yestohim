import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * Connections, through the browser, and the two Phase 12 seams that are gone.
 *
 * The database suites prove the rules and the live suite proves the API. What
 * neither can prove is the product claim: that this does not *look* like a
 * follow button, that it is absent for people you have no history with, and
 * that no screen anywhere shows a number.
 */

test.describe.configure({ mode: 'serial' });

let asker: TestPerson;
let helper: TestPerson;
let stranger: TestPerson;
let needId: string;

test.beforeAll(async () => {
  asker = await createPerson('Anna');
  helper = await createPerson('Hugo');
  stranger = await createPerson('Sven');

  const { data: need } = await admin
    .from('needs')
    .insert({
      author_id: asker.id,
      title: `Begleitung zum Amt ${Date.now()}`,
      description: 'Zwei Seiten Formular und ich möchte nicht allein hin.',
      visibility: 'public',
      city: 'Mainz',
    })
    .select('id')
    .single();
  needId = need!.id;

  // A completed offer is what makes these two eligible. Written directly: the
  // workflow itself is loop.spec's subject, and this spec starts after it.
  const { data: offer } = await admin
    .from('help_offers')
    .insert({ need_id: needId, helper_id: helper.id, message: 'Ich komme mit.' })
    .select('id')
    .single();

  for (const status of ['accepted', 'in_progress', 'completed']) {
    await admin.from('help_offers').update({ status }).eq('id', offer!.id);
  }
});

test.afterAll(async () => {
  await admin.from('needs').delete().eq('id', needId);
  await cleanUp();
});

test('there is no control at all on a stranger’s profile', async ({ page }) => {
  await signIn(page, stranger);
  await page.goto(`/de/people/${asker.id}`);

  // Not disabled, not greyed out, not "request" — absent. There is nothing to
  // ask for, so there is nothing on screen suggesting you could ask.
  await expect(page.getByRole('button', { name: 'Wir kennen uns' })).toHaveCount(0);
  await expect(page.getByText('Noch nichts zwischen euch')).toHaveCount(0);
});

test('and no Follow button anywhere on any profile', async ({ page }) => {
  await signIn(page, helper);

  for (const id of [asker.id, stranger.id]) {
    await page.goto(`/de/people/${id}`);
    const body = await page.locator('body').innerText();

    for (const word of ['Folgen', 'Follower', 'Abonnieren', 'Follow']) {
      expect(body, `"${word}" appeared on a profile`).not.toContain(word);
    }
  }
});

test('somebody you finished helping can be acknowledged', async ({ page }) => {
  await signIn(page, helper);
  await page.goto(`/de/people/${asker.id}`);

  await expect(page.getByRole('button', { name: 'Wir kennen uns' })).toBeVisible();
  await page.getByRole('button', { name: 'Wir kennen uns' }).click();

  await expect
    .poll(
      async () => {
        const { count } = await admin
          .from('connection_acknowledgements')
          .select('from_profile_id', { count: 'exact', head: true })
          .eq('from_profile_id', helper.id)
          .eq('to_profile_id', asker.id);
        return count;
      },
      { timeout: 20_000 },
    )
    .toBe(1);

  // One side is not a connection, and the screen says so rather than implying
  // a relationship that does not exist yet.
  const { data: connected } = await admin.rpc('are_connected', {
    p_a: helper.id,
    p_b: asker.id,
  });
  expect(connected).toBe(false);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Doch nicht' })).toBeVisible();
});

test('the other person is shown it on their own profile, and can answer', async ({ page }) => {
  await signIn(page, asker);
  await page.goto('/de/profile');

  await expect(page.getByText('Wartet auf eine Antwort')).toBeVisible();
  await page.getByRole('button', { name: 'Wir kennen uns' }).first().click();

  await expect
    .poll(
      async () => {
        const { data } = await admin.rpc('are_connected', {
          p_a: helper.id,
          p_b: asker.id,
        });
        return data;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
});

test('a connections-only story reaches a connection and nobody else', async ({ page }) => {
  const { data: story } = await admin
    .from('impacts')
    .insert({
      author_id: asker.id,
      title: `Was an dem Tag passiert ist ${Date.now()}`,
      story: 'Nur für die Menschen, mit denen ich das durchgemacht habe.',
      visibility: 'connections',
      status: 'published',
      city: 'Mainz',
    })
    .select('id, title')
    .single();

  await signIn(page, helper);
  await page.goto(`/de/impact/${story!.id}`);
  await expect(page.getByRole('heading', { name: story!.title })).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, stranger);
  await page.goto(`/de/impact/${story!.id}`);
  await expect(page.getByRole('heading', { name: story!.title })).toHaveCount(0);

  await admin.from('impacts').delete().eq('id', story!.id);
});

test('your own connections are people, never a number', async ({ page }) => {
  await signIn(page, asker);
  await page.goto('/de/profile');

  await expect(
    page.getByRole('heading', { name: 'Menschen, mit denen du etwas durchgemacht hast' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Hugo/ }).first()).toBeVisible();

  // The claim in one assertion: nothing on this page renders a count of them.
  const section = page
    .locator('section')
    .filter({ hasText: 'Menschen, mit denen du etwas durchgemacht hast' });
  await expect(section).not.toContainText(/\b\d+\s*(Verbindungen|Kontakte|Follower)/);
});

test('but somebody else’s connections are nobody’s business', async ({ page }) => {
  await signIn(page, stranger);
  await page.goto(`/de/people/${asker.id}`);

  // There is no query that would answer this, so there is no section. If one
  // ever appears, it is a follower list with a different word on it.
  await expect(
    page.getByRole('heading', { name: 'Menschen, mit denen du etwas durchgemacht hast' }),
  ).toHaveCount(0);
  await expect(page.getByText('Hugo')).toHaveCount(0);
});

test('the connections privacy mode is selectable on the story form', async ({ page }) => {
  await signIn(page, asker);
  await page.goto('/de/impact/new');

  const select = page.getByLabel('Sichtbarkeit');
  await select.selectOption('connections');

  // The explainer says what it means, and specifically that it is not a
  // follower list — the copy it replaced said "reserved for when connections
  // exist".
  await expect(page.getByText(/Keine Follower/)).toBeVisible();
});

/**
 * The other half of Phase 21: the seams are gone, not reworded.
 */
test('a community page shows no pending sections', async ({ page }) => {
  const slug = `e2e-scoped-${Date.now()}`;
  const { data: community } = await admin
    .from('communities')
    .insert({
      slug,
      name: 'Nachbarn in Mainz',
      description: 'Eine Straße, auf der Leute einander ohnehin aushelfen.',
      created_by: asker.id,
      city: 'Mainz',
    })
    .select('id')
    .single();

  await signIn(page, asker);
  await page.goto(`/de/communities/${slug}`);

  await expect(page.getByRole('heading', { name: 'Nachbarn in Mainz' })).toBeVisible();

  const body = await page.locator('body').innerText();
  for (const word of ['Initiativen', 'Kommende Aktivitäten', 'Kommt bald', 'späteren Phase']) {
    expect(body, `"${word}" is still on the community page`).not.toContain(word);
  }

  await admin.from('communities').delete().eq('id', community!.id);
});

test('and a community cannot be given a connections audience', async ({ page }) => {
  await signIn(page, asker);
  await page.goto('/de/communities/new');

  const options = await page.getByLabel('Wer diese Gemeinschaft sehen kann').innerText();
  expect(options).not.toContain('Menschen, die ich hier kenne');
});

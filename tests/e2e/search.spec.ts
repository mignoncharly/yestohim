import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * Search, filters and pagination, through the browser.
 *
 * The policy suite already proves `search_everything()` cannot return a row
 * the reader may not read. What it cannot prove is the thing that actually
 * ships: that the box in the header reaches that function, that a filtered
 * list is a URL somebody can send, and that "show more" continues rather than
 * repeating.
 *
 * The privacy check is repeated here on purpose. It is the one claim in this
 * phase where being wrong is not a bug but a disclosure, and it is worth
 * asserting at every layer that can be wrong independently.
 */

test.describe.configure({ mode: 'serial' });

let author: TestPerson;
let stranger: TestPerson;
const created: string[] = [];

/** A word that will not collide with anything any other spec wrote. */
const SECRET = `Aufenthaltstitel${Date.now()}`;
const PUBLIC = `Kitaplatzsuche${Date.now()}`;

test.beforeAll(async () => {
  author = await createPerson('Wera');
  stranger = await createPerson('Stan');

  const { data } = await admin
    .from('impacts')
    .insert([
      {
        author_id: author.id,
        title: `Gemeinsame ${PUBLIC}`,
        story: 'Wir haben drei Familien bei der Anmeldung begleitet.',
        visibility: 'public',
        status: 'published',
        city: 'Mainz',
      },
      {
        author_id: author.id,
        title: `Etwas sehr Privates ${SECRET}`,
        story: `Ein Nachbar hat mir beim ${SECRET} geholfen und niemand soll das lesen.`,
        visibility: 'private',
        status: 'published',
        city: 'Mainz',
      },
    ])
    .select('id');

  for (const row of data ?? []) created.push(row.id);
});

test.afterAll(async () => {
  if (created.length > 0) await admin.from('impacts').delete().in('id', created);
  await cleanUp();
});

test('the header box reaches the results page', async ({ page }) => {
  await signIn(page, stranger);
  await page.goto('/de');

  await page.getByRole('searchbox', { name: 'Suchen' }).fill(PUBLIC);
  await page.getByRole('searchbox', { name: 'Suchen' }).press('Enter');

  await expect(page).toHaveURL(new RegExp(`/de/search\\?q=${PUBLIC}`));
  await expect(page.getByRole('link', { name: `Gemeinsame ${PUBLIC}` })).toBeVisible();
});

test('a private story is not findable by anybody else, by any of its words', async ({ page }) => {
  await signIn(page, stranger);

  for (const term of [SECRET, 'Privates', `Nachbar ${SECRET}`]) {
    await page.goto(`/de/search?q=${encodeURIComponent(term)}`);
    await expect(
      page.getByRole('link', { name: new RegExp('Etwas sehr Privates') }),
      `"${term}" surfaced a private story`,
    ).toHaveCount(0);
  }
});

test('but its author still finds it', async ({ page }) => {
  await signIn(page, author);
  await page.goto(`/de/search?q=${encodeURIComponent(SECRET)}`);

  await expect(page.getByRole('link', { name: new RegExp('Etwas sehr Privates') })).toBeVisible();
});

test('a search page is never offered to a crawler', async ({ page }) => {
  await signIn(page, stranger);
  const response = await page.goto('/de/search?q=test');
  const html = (await response?.text()) ?? '';

  // Every query somebody runs here would otherwise become a public URL, and
  // the queries people run on this product are "Aufenthalt", "Schulden",
  // "Pflege".
  expect(html).toContain('noindex');
});

test('a filtered list of requests is a URL', async ({ page }) => {
  const urgent = `Dringende Anfrage ${Date.now()}`;
  const { data } = await admin
    .from('needs')
    .insert({
      author_id: author.id,
      title: urgent,
      description: 'Etwas, das schnell passieren muss.',
      visibility: 'public',
      city: 'Mainz',
      urgency: 'urgent',
    })
    .select('id')
    .single();

  await signIn(page, stranger);
  await page.goto('/de/needs');

  await page.getByRole('link', { name: 'Dringend', exact: true }).click();

  await expect(page).toHaveURL(/urgency=urgent/);
  // Scoped to the content column: the desktop contextual panel lists nearby
  // requests too, so the same title legitimately appears twice on this page.
  await expect(
    page.getByRole('main').getByRole('link', { name: urgent, exact: true }),
  ).toBeVisible();

  // Toggling the same chip removes it. A filter you cannot see how to undo is
  // a trap.
  await page.getByRole('link', { name: 'Dringend', exact: true }).click();
  await expect(page).not.toHaveURL(/urgency=/);

  await admin.from('needs').delete().eq('id', data!.id);
});

test('an invented filter degrades to the unfiltered list rather than erroring', async ({
  page,
}) => {
  await signIn(page, stranger);
  const response = await page.goto('/de/needs?urgency=immediately&category=astrology');

  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Bedarfe' })).toBeVisible();
});

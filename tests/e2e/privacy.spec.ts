import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, makeStaff, signIn, type TestPerson } from './fixtures';

/**
 * Privacy boundaries and unauthorized access, as regressions.
 *
 * Every one of these is already enforced by a policy and already tested in
 * SQL. They are repeated here because a policy protects a *query*, and a page
 * is made of several — one careless server component that fetches with the
 * service role, or one `notFound()` that renders the title in its error
 * message, undoes the lot without any policy changing.
 *
 * These are the tests that should fail loudest, so they assert on what is on
 * the screen rather than on what an API returned.
 */

test.describe.configure({ mode: 'serial' });

let author: TestPerson;
let stranger: TestPerson;
let moderator: TestPerson;
let privateStoryId: string;

test.beforeAll(async () => {
  author = await createPerson('Autorin');
  stranger = await createPerson('Fremde');
  moderator = await createPerson('Modin');
  await makeStaff(moderator, 'moderator');

  const { data } = await admin
    .from('impacts')
    .insert({
      author_id: author.id,
      title: 'Etwas Privates über meine Familie',
      story: 'Ein privater Text, den außer mir niemand lesen darf.',
      visibility: 'private',
      status: 'published',
    })
    .select('id')
    .single();
  privateStoryId = data!.id;
});

test.afterAll(async () => {
  await cleanUp();
});

test('a private story is not on the page for anybody else', async ({ page }) => {
  await signIn(page, stranger);
  await page.goto(`/de/impact/${privateStoryId}`);

  await expect(page.getByText('privater Text')).toHaveCount(0);
  await expect(page.getByText('Etwas Privates über meine Familie')).toHaveCount(0);

  // Not found rather than forbidden: telling somebody that a story exists but
  // is not for them is itself a disclosure.
  await expect(page.locator('body')).not.toContainText('Familie');
});

test('its author still sees it', async ({ page }) => {
  await signIn(page, author);
  await page.goto(`/de/impact/${privateStoryId}`);
  await expect(page.getByText('privater Text')).toBeVisible();
});

test('a private story is absent from the feed', async ({ page }) => {
  await signIn(page, stranger);
  await page.goto('/de');
  await expect(page.locator('body')).not.toContainText('Etwas Privates');
});

test('the moderation queue is not reachable by an ordinary account', async ({ page }) => {
  await signIn(page, stranger);
  await page.goto('/de/staff');

  await expect(page).not.toHaveURL(/\/staff$/);
  await expect(page.locator('body')).not.toContainText('Gemeldete Inhalte');
});

test('the numbers are not reachable by a moderator', async ({ page }) => {
  // Moderating a queue and seeing how the product is doing are different jobs
  // with different reasons to be trusted.
  await signIn(page, moderator);
  await page.goto('/de/staff/metrics');
  await expect(page).not.toHaveURL(/\/metrics$/);
});

test('a moderator reaches the queue, and the look is logged', async ({ page }) => {
  const { data: reported } = await admin
    .from('impacts')
    .insert({
      author_id: author.id,
      title: 'Eine öffentliche Geschichte',
      story: 'Diese Geschichte wird gemeldet, damit es einen Fall zu prüfen gibt.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();

  const { data: openedCase } = await admin
    .from('moderation_cases')
    .insert({
      entity_type: 'impact',
      entity_id: reported!.id,
      reported_by: stranger.id,
      source: 'report',
      reason: 'spam',
    })
    .select('id')
    .single();

  await signIn(page, moderator);
  await page.goto('/de/staff');
  // `.first()` rather than an exact match: the queue is shared, and asserting
  // that exactly one case exists would make this test fail whenever somebody
  // else's case happens to be open.
  await expect(page.getByText('Spam oder Werbung').first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Ansehen/i }).first()).toBeVisible();

  const before = await countSubjectViews(moderator.id);
  await page.goto(`/de/staff/${openedCase!.id}`);
  await expect(page.getByText('damit es einen Fall zu prüfen gibt')).toBeVisible();

  await expect
    .poll(() => countSubjectViews(moderator.id), { timeout: 15_000 })
    .toBe(before + 1);
});

test('an uninvited account lands on the waiting list, not in the product', async ({ page }) => {
  const uninvited = await createPerson('Ungeladen', { invited: false });
  await signIn(page, uninvited);

  await page.goto('/de/needs');
  await expect(page).toHaveURL(/waiting-list/);
  await expect(page.getByText(/Warteliste/i)).toBeVisible();

  // And the account survives, which is the promise the page makes.
  const { data } = await admin.from('profiles').select('id').eq('id', uninvited.id).maybeSingle();
  expect(data?.id).toBe(uninvited.id);
});

async function countSubjectViews(actorId: string): Promise<number> {
  const { count } = await admin
    .from('audit_logs')
    .select('id', { count: 'exact', head: true })
    .eq('event_type', 'moderation.subject_viewed')
    .eq('actor_id', actorId);
  return count ?? 0;
}

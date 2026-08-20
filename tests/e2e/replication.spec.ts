import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * Replication, through the browser.
 *
 * `loop.spec.ts` opens by naming the roadmap's exit criterion — "signup →
 * create Need → offer help → resolve Need → create Recognition → **replicate
 * Impact**" — and then never asserts the last step. The audit found it because
 * the comment said one thing and the file did another; this is the file that
 * makes the comment true.
 *
 * It is worth a browser test rather than only a policy check because the
 * feature's honesty lives in the gap between two buttons. Saying "I will do
 * this too" costs nothing and creates no lineage — an intention is not impact,
 * and a chain full of things people meant to do would be worthless. Pointing
 * at the story you actually wrote is what joins the chain. A UI that collapsed
 * those into one click would still pass every database test.
 */

test.describe.configure({ mode: 'serial' });

let karl: TestPerson;
let hana: TestPerson;
let originalId: string;
let replicaId: string;

test.beforeAll(async () => {
  karl = await createPerson('Karl', { city: 'Herzberg' });
  hana = await createPerson('Hana', { city: 'Hamburg' });

  // The thing to be copied. Created with the service role: this spec is about
  // what happens *after* a story exists, and loop.spec already covers writing
  // one through the form.
  const { data } = await admin
    .from('impacts')
    .insert({
      author_id: karl.id,
      title: 'Ein Nachmittag für zehn Kinder in Herzberg',
      story:
        'Wir haben den Gemeindesaal geliehen, zehn Kinder eingeladen und einen Nachmittag lang gebastelt.',
      visibility: 'public',
      status: 'published',
      city: 'Herzberg',
    })
    .select('id')
    .single();
  originalId = data!.id;

  // Hana's own story, written before she links it — the order a real person
  // does it in, and the order the feature assumes.
  const { data: replica } = await admin
    .from('impacts')
    .insert({
      author_id: hana.id,
      title: 'Derselbe Nachmittag, jetzt in Hamburg',
      story: 'Achtzehn Kinder, dieselbe Idee, ein anderer Stadtteil.',
      visibility: 'public',
      status: 'published',
      city: 'Hamburg',
    })
    .select('id')
    .single();
  replicaId = replica!.id;
});

test.afterAll(async () => {
  await admin.from('impacts').delete().in('id', [originalId, replicaId]);
  await cleanUp();
});

test('the author is not invited to replicate their own story', async ({ page }) => {
  await signIn(page, karl);
  await page.goto(`/de/impact/${originalId}`);

  await expect(page.getByRole('heading', { name: 'Könntest du das auch tun?' })).toHaveCount(0);
});

test('declaring an intent records an intent and nothing more', async ({ page }) => {
  await signIn(page, hana);
  await page.goto(`/de/impact/${originalId}`);

  await expect(page.getByRole('heading', { name: 'Könntest du das auch tun?' })).toBeVisible();
  await page
    .getByLabel('Was du ergänzen möchtest')
    .fill('Das könnten wir im Gemeindezentrum in Hamburg machen.');
  await page.getByRole('button', { name: 'Das möchte ich auch tun' }).click();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('impact_replications')
          .select('status, replica_impact_id')
          .eq('declared_by', hana.id)
          .maybeSingle();
        return data;
      },
      { timeout: 20_000 },
    )
    .toMatchObject({ status: 'intent', replica_impact_id: null });

  // An intention is not impact. Until a real story is attached, nothing joins
  // the chain — which is the claim the product makes on this screen.
  const { count } = await admin
    .from('impact_relations')
    .select('id', { count: 'exact', head: true })
    .eq('parent_impact_id', originalId);
  expect(count, 'an intent created lineage').toBe(0);

  await expect(page.getByRole('heading', { name: 'Du hast gesagt, du machst das auch' })).toBeVisible();
});

test('linking the story that came of it is what joins the chain', async ({ page }) => {
  await signIn(page, hana);
  await page.goto(`/de/impact/${originalId}`);

  await page.getByLabel('Welche deiner Geschichten ist daraus entstanden?').selectOption(replicaId);
  await page.getByRole('button', { name: 'Meine Geschichte verlinken' }).click();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from('impact_replications')
          .select('status, replica_impact_id')
          .eq('declared_by', hana.id)
          .maybeSingle();
        return data?.status === 'completed' ? data.replica_impact_id : null;
      },
      { timeout: 20_000 },
    )
    .toBe(replicaId);

  // Now there is lineage, and it points the right way: the copy descends from
  // the original, not the other way round.
  const { data: relation } = await admin
    .from('impact_relations')
    .select('parent_impact_id, child_impact_id, relation_type')
    .eq('parent_impact_id', originalId)
    .maybeSingle();

  expect(relation?.child_impact_id).toBe(replicaId);
  expect(relation?.relation_type).toBe('replication');

  await expect(page.getByRole('heading', { name: 'Du hast das weitergetragen' })).toBeVisible();
});

test('the chain is visible on the original, from Herzberg to Hamburg', async ({ page }) => {
  await signIn(page, karl);
  await page.goto(`/de/impact/${originalId}`);

  const chain = page.getByRole('heading', { name: 'Woher das kam und was daraus wurde' });
  await expect(chain).toBeVisible();
  await expect(page.getByText('Derselbe Nachmittag, jetzt in Hamburg')).toBeVisible();
});

test("and it counts in the original author's ripple", async ({ page }) => {
  await signIn(page, karl);
  await page.goto(`/de/impact/${originalId}`);

  // One initiative came of it. The ripple is four separate facts and
  // deliberately no total, so this asserts the one that changed.
  await expect(page.getByText(/1\s*Initiative daraus entstanden/)).toBeVisible();
});

test('withdrawing the link removes the lineage again', async ({ page }) => {
  await signIn(page, hana);
  await page.goto(`/de/impact/${originalId}`);

  await page.getByRole('button', { name: 'Verlinkung lösen' }).click();

  await expect
    .poll(
      async () => {
        const { count } = await admin
          .from('impact_relations')
          .select('id', { count: 'exact', head: true })
          .eq('parent_impact_id', originalId);
        return count;
      },
      { timeout: 20_000 },
    )
    .toBe(0);

  // Hana's own story survives. Unpicking a claim about how two things relate
  // must never delete somebody's account of what they did.
  const { data: still } = await admin
    .from('impacts')
    .select('id, status')
    .eq('id', replicaId)
    .single();
  expect(still?.status).toBe('published');
});

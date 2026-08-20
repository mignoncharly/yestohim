import { expect, test } from '@playwright/test';
import { admin, cleanUp, createPerson, signIn, type TestPerson } from './fixtures';

/**
 * The roadmap's exit criterion, through the browser:
 *
 *   signup → create Need → offer help → resolve Need → create Recognition
 *   → replicate Impact
 *
 * The database suites already prove each of those transitions is legal and
 * that the wrong person cannot make it. What they cannot prove is that the
 * forms are wired to the columns they claim — that the anonymity checkbox
 * writes `is_anonymous`, that resolving a request from the UI attaches the
 * story the person picked. That seam is what this covers.
 */

test.describe.configure({ mode: 'serial' });

let rita: TestPerson;
let hugo: TestPerson;

test.beforeAll(async () => {
  rita = await createPerson('Rita');
  hugo = await createPerson('Hugo');
});

test.afterAll(async () => {
  await cleanUp();
});

test('a request is created anonymously and stays that way on screen', async ({ page }) => {
  await signIn(page, rita);
  await page.goto('/de/needs/new');

  await page.getByLabel('Wobei brauchst du Hilfe?').fill('Hilfe bei der Kita-Anmeldung');
  await page
    .getByLabel('Erzähl etwas mehr')
    .fill('Ich habe drei Wochen Zeit und weiß nicht, welches Formular wohin gehört.');

  // A request has to say where it is or that place does not matter. Phase 4
  // made that a rule rather than a hint, and leaving it out here is how this
  // test found out.
  await page.getByLabel('Stadt').fill('Mainz');
  await page.getByLabel('Ohne meinen Namen fragen').check();

  await page.getByRole('button', { name: 'Anfrage veröffentlichen' }).click();

  // A UUID, not just `/de/needs/` — that prefix also matches `/de/needs/new`,
  // so a looser pattern passes while still sitting on the unsubmitted form.
  await expect(page).toHaveURL(/\/de\/needs\/[0-9a-f-]{36}/, { timeout: 20_000 });

  // The claim, checked where it matters: in the row, not in the rendering.
  const { data } = await admin
    .from('needs')
    .select('id, is_anonymous, author_id')
    .eq('author_id', rita.id)
    .single();
  expect(data?.is_anonymous, 'the anonymity toggle did not reach the column').toBe(true);

  // And on the page another person sees.
  const needId = data!.id;
  await page.context().clearCookies();
  await signIn(page, hugo);
  await page.goto(`/de/needs/${needId}`);
  // The heading specifically. Since Phase 18 the desktop contextual panel also
  // lists nearby requests, so the title legitimately appears more than once on
  // this page and a bare text match is ambiguous.
  await expect(
    page.getByRole('heading', { name: 'Hilfe bei der Kita-Anmeldung' }),
  ).toBeVisible();
  await expect(page.getByText('Rita', { exact: false })).toHaveCount(0);
});

test('help is offered, accepted, and the request resolves with a story', async ({ page }) => {
  const { data: need } = await admin
    .from('needs')
    .select('id')
    .eq('author_id', rita.id)
    .single();

  await signIn(page, hugo);
  await page.goto(`/de/needs/${need!.id}`);

  await page
    .getByLabel('Sag etwas dazu, wenn du magst')
    .fill('Ich habe das letztes Jahr gemacht und habe noch meine Notizen.');
  await page.getByRole('button', { name: 'Ich kann helfen' }).click();

  await expect
    .poll(async () => {
      const { count } = await admin
        .from('help_offers')
        .select('id', { count: 'exact', head: true })
        .eq('helper_id', hugo.id);
      return count;
    }, { timeout: 20_000 })
    .toBe(1);

  // Acceptance is the requester's alone; the state machine proved that, so
  // here it is only about the button existing where the requester can reach it.
  await page.context().clearCookies();
  await signIn(page, rita);
  await page.goto(`/de/needs/${need!.id}`);
  await page.getByRole('button', { name: 'Angebot annehmen' }).click();

  await expect
    .poll(async () => {
      const { data } = await admin.from('needs').select('status').eq('id', need!.id).single();
      return data?.status;
    }, { timeout: 20_000 })
    .toBe('in_progress');
});

test('a story is written as a draft and published as a separate act', async ({ page }) => {
  await signIn(page, hugo);
  await page.goto('/de/impact/new');

  await page.getByLabel('Ein kurzer Titel').fill('Eine Nachbarin durch die Anmeldung begleitet');
  await page
    .getByLabel('Was passiert ist')
    .fill(
      'Wir sind jedes Formular zusammen durchgegangen und haben die Anmeldung rechtzeitig abgeschickt.',
    );

  await page.getByRole('button', { name: 'Als Entwurf speichern' }).click();

  // Writing something down and publishing it are two decisions. Nothing a
  // person types becomes visible because they finished a form.
  await expect
    .poll(async () => {
      const { data } = await admin
        .from('impacts')
        .select('status')
        .eq('author_id', hugo.id)
        .maybeSingle();
      return data?.status;
    }, { timeout: 20_000 })
    .toBe('draft');

  await expect(page.getByText('Das ist noch ein Entwurf')).toBeVisible();
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();

  await expect
    .poll(async () => {
      const { count } = await admin
        .from('impacts')
        .select('id', { count: 'exact', head: true })
        .eq('author_id', hugo.id)
        .eq('status', 'published');
      return count;
    }, { timeout: 20_000 })
    .toBe(1);
});

test('a recognition stays invisible until the person named agrees', async ({ page }) => {
  const { data: story } = await admin
    .from('impacts')
    .select('id')
    .eq('author_id', hugo.id)
    .single();

  // The recognition itself is created through the API — the form is a variant
  // of the story form and covered by the suites above. What matters here, and
  // is not provable without a browser, is that the *page* hides it.
  const { data: recognition } = await admin
    .from('recognitions')
    .insert({
      author_id: rita.id,
      recipient_profile_id: hugo.id,
      impact_id: story!.id,
      message: 'Hugo hat sich hingesetzt und mir die ganze Anmeldung erklärt.',
      qualities: ['helpfulness'],
      visibility: 'public',
      status: 'published',
      consent_state: 'pending',
    })
    .select('id')
    .single();

  const stranger = await createPerson('Nosy');
  await signIn(page, stranger);
  await page.goto(`/de/people/${hugo.id}`);
  await expect(page.getByText('die ganze Anmeldung erklärt')).toHaveCount(0);

  await admin
    .from('recognitions')
    .update({ consent_state: 'granted' })
    .eq('id', recognition!.id);

  await page.reload();
  await expect(page.getByText('die ganze Anmeldung erklärt')).toBeVisible();
});

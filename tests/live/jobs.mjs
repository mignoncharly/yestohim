/**
 * Background work, against a live Supabase project.
 *
 * The policy suite proves the triggers and the queue in isolation. This proves
 * the thing the exit gate actually asks about: that publishing through the real
 * API enqueues and returns, that the queue holds the right references and no
 * words, and that giving up on a provider ends with a human being asked to look
 * rather than with silence.
 *
 * It never calls OpenAI. Draining is exercised by marking results directly,
 * because what is being tested is the failure handling — and a test that
 * depends on a third party to prove independence from a third party would be a
 * strange thing to write.
 *
 * Run with:  node tests/live/jobs.mjs
 */

import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../setup/env.mjs';

const env = loadEnv();
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(URL_, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const anon = createClient(URL_, ANON, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const stamp = Date.now();
const PASSWORD = 'correct horse battery staple';
const person = { email: `jobs-${stamp}@example.com` };
const created = [];

async function main() {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: person.email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: 'Jo' },
  });
  if (error) throw new Error(error.message);
  person.id = user.user.id;
  created.push(person.id);

  await admin.from('beta_invitations').insert({ email: person.email });
  await admin
    .from('profiles')
    .update({ age_confirmed_at: new Date().toISOString(), city: 'Mainz' })
    .eq('id', person.id);

  const { data: session } = await anon.auth.signInWithPassword({
    email: person.email,
    password: PASSWORD,
  });
  person.db = createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
  });

  console.log('\n— publishing enqueues, and returns —');

  const before = Date.now();
  const { data: story, error: publishError } = await person.db
    .from('impacts')
    .insert({
      author_id: person.id,
      title: `Ein öffentlicher Nachmittag ${stamp}`,
      story: 'Wir haben zehn Kinder eingeladen und einen Nachmittag lang gebastelt.',
      visibility: 'public',
      status: 'published',
      city: 'Mainz',
    })
    .select('id')
    .single();
  const elapsed = Date.now() - before;

  check('publishing succeeds', Boolean(story?.id), publishError?.message);

  // The exit gate, measured. Two OpenAI round trips used to sit inside this
  // write; the classifier alone is rarely under a second. A generous ceiling,
  // because this is a network round trip to another continent — it is checking
  // that nothing *else* is in there.
  check(
    'and returns without waiting on a third party',
    elapsed < 3_000,
    `${elapsed}ms — something is being awaited on the publish path again`,
  );

  const { data: queued } = await admin
    .from('screening_queue')
    .select('id, trigger, status, entity_type')
    .eq('entity_id', story.id);

  check('the story is queued for screening', queued?.length === 1, JSON.stringify(queued));
  check('as a publication rather than a report', queued?.[0]?.trigger === 'publication');
  check('and it starts pending', queued?.[0]?.status === 'pending');

  console.log('\n— what the queue may and may not hold —');

  const { data: privateStory } = await person.db
    .from('impacts')
    .insert({
      author_id: person.id,
      title: `Etwas Privates ${stamp}`,
      story: 'Über meinen Aufenthaltstitel, und das geht niemanden etwas an.',
      visibility: 'private',
      status: 'published',
    })
    .select('id')
    .single();

  const { data: privateQueued } = await admin
    .from('screening_queue')
    .select('id')
    .eq('entity_id', privateStory.id);

  check(
    'a private story is never queued for a third party',
    privateQueued?.length === 0,
    'a private story reached the screening queue',
  );

  const { data: draft } = await person.db
    .from('impacts')
    .insert({
      author_id: person.id,
      title: `Ein Entwurf ${stamp}`,
      story: 'Noch nicht fertig.',
      visibility: 'public',
      status: 'draft',
    })
    .select('id')
    .single();

  const { data: draftQueued } = await admin
    .from('screening_queue')
    .select('id')
    .eq('entity_id', draft.id);

  check('nor is a draft', draftQueued?.length === 0);

  const { data: readQueue } = await person.db.from('screening_queue').select('id');
  check(
    'the queue is unreadable by an ordinary account',
    (readQueue ?? []).length === 0,
    'a client can enumerate what is about to be looked at',
  );

  console.log('\n— giving up towards a person, never towards silence —');

  const jobId = queued[0].id;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await admin.from('screening_queue').update({ attempts: attempt }).eq('id', jobId);
    await admin.rpc('mark_screening_result', {
      p_id: jobId,
      p_ok: false,
      p_error: 'provider 503',
    });
  }

  const { data: after } = await admin
    .from('screening_queue')
    .select('status')
    .eq('id', jobId)
    .single();
  check('a job that keeps failing stops retrying', after?.status === 'failed');

  const { count: cases } = await admin
    .from('moderation_cases')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', story.id);
  check(
    'and a human is asked to look anyway',
    cases === 1,
    'an unscreened story reached nobody at all',
  );

  // And the story is still published. This is the direction the whole design
  // fails in: unscreened and visible, never unpublished.
  const { data: still } = await admin
    .from('impacts')
    .select('status, visibility')
    .eq('id', story.id)
    .single();
  check(
    'the story is still published',
    still?.status === 'published' && still?.visibility === 'public',
  );

  console.log('\n— the retention sweep says it ran —');

  const { data: sweep, error: sweepError } = await admin.rpc('purge_expired_data');
  check('the sweep runs', !sweepError && sweep !== null, sweepError?.message);
  check(
    'and reports every window it enforces',
    sweep && 'emails' in sweep && 'deliveries' in sweep && 'screenings' in sweep,
    JSON.stringify(sweep),
  );

  const { data: swept } = await admin
    .from('audit_logs')
    .select('actor_id, occurred_at')
    .eq('event_type', 'retention.swept')
    .order('occurred_at', { ascending: false })
    .limit(1);

  check('it leaves an audit record', (swept ?? []).length === 1);
  check(
    'attributed to nobody, because a schedule is not a person',
    swept?.[0]?.actor_id === null,
  );

  console.log('\n— cleanup —');
  await admin.from('impacts').delete().in('id', [story.id, privateStory.id, draft.id]);
  await admin.from('moderation_cases').delete().eq('entity_id', story.id);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => undefined);
  await admin.from('beta_invitations').delete().eq('email', person.email);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => undefined);
  process.exit(1);
});

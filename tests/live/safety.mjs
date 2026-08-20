/**
 * Trust, safety and data rights, against a live Supabase project.
 *
 * The exit criteria here include one prohibition — "no universal Impact
 * Score/leaderboard is introduced" — and several promises to a person about
 * their own data. Both are checked here rather than only in SQL, because the
 * client is the surface a person actually touches.
 *
 * Run with:  node tests/live/safety.mjs
 */

import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../setup/env.mjs';

const env = loadEnv();

const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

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
const people = {
  ana: { email: `safe-ana-${stamp}@example.com` },
  bud: { email: `safe-bud-${stamp}@example.com` },
};
const created = [];

async function main() {
  for (const [name, person] of Object.entries(people)) {
    const { data, error } = await admin.auth.admin.createUser({
      email: person.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: name[0].toUpperCase() + name.slice(1) },
    });
    if (error) throw new Error(`${name}: ${error.message}`);
    person.id = data.user.id;
    created.push(person.id);
    const { data: session } = await anon.auth.signInWithPassword({
      email: person.email,
      password: PASSWORD,
    });
    person.db = createClient(URL, ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
    });
  }
  const { ana, bud } = people;

  console.log('\n— the age floor —');
  const { error: unattested } = await ana.db.from('impacts').insert({
    author_id: ana.id,
    title: 'A story before confirming the age floor',
    story: 'This should not be publishable to strangers until the floor is confirmed.',
    visibility: 'public',
    status: 'published',
  });
  check('publishing publicly needs the attestation', Boolean(unattested), 'guard allowed it');

  const { data: privateOk, error: privateErr } = await ana.db
    .from('impacts')
    .insert({
      author_id: ana.id,
      title: 'Something I keep to myself',
      story: 'An unattested account can still use the product; it just cannot broadcast.',
      visibility: 'private',
      status: 'published',
    })
    .select('id')
    .single();
  // Also the regression guard for the policy fix: this is an
  // `insert … returning`, which a self-referencing read policy silently breaks.
  check('but the floor limits reach, not use', Boolean(privateOk?.id), privateErr?.message);

  for (const person of [ana, bud]) {
    await person.db
      .from('profiles')
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', person.id);
  }
  const { data: anaProfile } = await ana.db
    .from('profiles')
    .select('*')
    .eq('id', ana.id)
    .single();
  check(
    'and no date of birth was ever asked for',
    !Object.keys(anaProfile ?? {}).some((k) =>
      ['date_of_birth', 'birth_date', 'dob', 'birthday'].includes(k),
    ),
    Object.keys(anaProfile ?? {}).join(),
  );

  console.log('\n— reporting —');
  const { data: story } = await ana.db
    .from('impacts')
    .insert({
      author_id: ana.id,
      title: 'A public story by Ana',
      story: 'Something Ana did that anybody may read about.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();

  const { data: caseId, error: reportError } = await bud.db.rpc('file_report', {
    p_entity_type: 'impact',
    p_entity_id: story.id,
    p_reason: 'spam',
    p_details: 'This looks like an advert.',
  });
  check('a person can report something', !reportError && Boolean(caseId), reportError?.message);

  const { data: queue, error: queueError } = await bud.db.from('moderation_cases').select('id');
  check(
    'without being able to read the queue they added to',
    queueError?.code === '42501' || queue?.length === 0,
    JSON.stringify({ code: queueError?.code, rows: queue?.length }),
  );

  const { error: reportAgain } = await bud.db.rpc('file_report', {
    p_entity_type: 'impact',
    p_entity_id: story.id,
    p_reason: 'spam',
    p_details: null,
  });
  check('reporting again is not an error', !reportAgain, reportAgain?.message);

  const { count: cases } = await admin
    .from('moderation_cases')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', story.id);
  check('and produced exactly one case', cases === 1, String(cases));

  console.log('\n— blocking is mutual —');
  const { data: beforeBlock } = await bud.db.from('impacts').select('id').eq('id', story.id);
  check('before a block the story is readable', beforeBlock?.length === 1);

  await ana.db.from('profile_blocks').insert({ blocker_id: ana.id, blocked_id: bud.id });

  const { data: afterBlock } = await bud.db.from('impacts').select('id').eq('id', story.id);
  check(
    'the blocked person stops seeing the blocker’s work',
    afterBlock?.length === 0,
    'a one-way block is not a block',
  );

  const { data: budSeesAna } = await bud.db.from('profiles').select('id').eq('id', ana.id);
  check('and their profile', budSeesAna?.length === 0);

  const { data: budSeesBlocks } = await bud.db.from('profile_blocks').select('blocker_id');
  check('learning you were blocked is not on offer', budSeesBlocks?.length === 0);

  await ana.db
    .from('profile_blocks')
    .delete()
    .eq('blocker_id', ana.id)
    .eq('blocked_id', bud.id);

  console.log('\n— muting is one-way, silent, and now enforced —');
  // Everything here is the muter's view. There is deliberately nothing to
  // assert on Bud's side: being muted has no observable consequence, and that
  // is the feature rather than a gap in the test.
  const { data: budStory } = await bud.db
    .from('impacts')
    .insert({
      author_id: bud.id,
      title: 'A public story by Bud',
      story: 'Something Bud did, which Ana is about to stop wanting to read about.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();

  const inFeedBefore = await ana.db
    .from('activity_feed')
    .select('event_id', { count: 'exact', head: true })
    .eq('entity_id', budStory.id);
  check('before a mute the story is in the reader’s feed', inFeedBefore.count === 1);

  const { error: muteError } = await ana.db
    .from('profile_mutes')
    .insert({ muter_id: ana.id, muted_id: bud.id });
  check('muting somebody is a write they are allowed to make', !muteError, muteError?.message);

  const inFeedAfter = await ana.db
    .from('activity_feed')
    .select('event_id', { count: 'exact', head: true })
    .eq('entity_id', budStory.id);
  check(
    'after it, the muted person’s work leaves the feed',
    inFeedAfter.count === 0,
    'has_muted() is not reaching the feed projection',
  );

  const { data: stillReadable } = await ana.db.from('impacts').select('id').eq('id', budStory.id);
  check(
    'but the story is still reachable if you go looking',
    stillReadable?.length === 1,
    'a mute must not act like a policy',
  );

  const { data: budSeesMutes } = await bud.db.from('profile_mutes').select('muter_id');
  check('and the muted person cannot find out', budSeesMutes?.length === 0);

  await ana.db
    .from('profile_mutes')
    .delete()
    .eq('muter_id', ana.id)
    .eq('muted_id', bud.id);

  console.log('\n— email is queued, and holds no words —');
  const { data: emailNeed } = await ana.db
    .from('needs')
    .insert({
      author_id: ana.id,
      title: 'Someone to sit with me at an appointment',
      description: 'It is a long form and I would rather not do it alone.',
      visibility: 'public',
      city: 'Mainz',
    })
    .select('id')
    .single();

  await bud.db.from('help_offers').insert({
    need_id: emailNeed.id,
    helper_id: bud.id,
    message: 'I can come along on Thursday morning if that suits.',
  });

  const { data: queued } = await admin
    .from('email_outbox')
    .select('id, notification_type, locale, payload, status')
    .eq('recipient_id', ana.id)
    .eq('notification_type', 'help.offered');

  check('an offer queues an email for the person who asked', queued?.length === 1);
  check(
    'and the queued row carries no words from the offer',
    !JSON.stringify(queued?.[0]?.payload ?? {}).includes('Thursday'),
    JSON.stringify(queued?.[0]?.payload),
  );
  check('nor from the request', !JSON.stringify(queued?.[0]?.payload ?? {}).includes('alone'));

  const { data: anaSeesOutbox } = await ana.db.from('email_outbox').select('id');
  check(
    'the queue is unreadable even by the person it is about',
    (anaSeesOutbox ?? []).length === 0,
    'who is being told what about whom is not public',
  );

  await admin.from('email_outbox').delete().eq('recipient_id', ana.id);
  await admin.from('needs').delete().eq('id', emailNeed.id);

  console.log('\n— rate limiting —');
  let hitLimit = false;
  for (let i = 0; i < 26; i += 1) {
    const { error } = await ana.db.from('needs').insert({
      author_id: ana.id,
      title: `Request number ${i}`,
      description: 'A request written to find where the flood protection actually stops.',
      visibility: 'public',
      city: 'Mainz',
    });
    if (error) {
      hitLimit = true;
      break;
    }
  }
  check('a flood of requests is stopped', hitLimit, 'twenty-six went through unchecked');

  console.log('\n— trust signals: evidence, with a floor —');
  const { data: noSignals } = await bud.db.rpc('trust_signals', { p_profile_id: ana.id });
  const mentoring = (noSignals ?? []).find((s) => s.signal === 'recognized_for_mentoring');
  check('one or two recognitions mint nothing', !mentoring);

  for (let i = 0; i < 3; i += 1) {
    await admin.from('recognitions').insert({
      author_id: bud.id,
      recipient_profile_id: ana.id,
      message: `Ana walked me through it patiently, time number ${i + 1}.`,
      qualities: ['mentoring'],
      visibility: 'public',
      status: 'published',
      consent_state: 'granted',
    });
  }

  const { data: withSignals } = await bud.db.rpc('trust_signals', { p_profile_id: ana.id });
  const label = (withSignals ?? []).find((s) => s.signal === 'recognized_for_mentoring');
  check('three independent people do', label?.evidence_count === 3, JSON.stringify(withSignals));

  check(
    'and the label carries its evidence, not a score',
    typeof label?.evidence_count === 'number' &&
      !Object.keys(label ?? {}).some((k) => ['score', 'rank', 'points'].includes(k)),
    Object.keys(label ?? {}).join(),
  );

  console.log('\n— data rights —');
  const { data: exported, error: exportError } = await ana.db.rpc('export_my_data');
  check('a person can take a copy of their data', !exportError, exportError?.message);
  check('containing their own profile', exported?.profile?.id === ana.id);
  check('and their own stories', Array.isArray(exported?.impacts) && exported.impacts.length > 0);

  const { data: withdrawn } = await ana.db.rpc('withdraw_all_consent');
  check('withdrawing consent unpicks every naming at once', withdrawn >= 3, String(withdrawn));

  const { data: stillVisible } = await bud.db
    .from('recognitions')
    .select('id')
    .eq('recipient_profile_id', ana.id)
    .eq('consent_state', 'granted');
  check('so the recognitions stop being visible', stillVisible?.length === 0);

  console.log('\n— deletion —');
  const { error: deleteError } = await ana.db.rpc('delete_my_account');
  check('a person can delete their own account', !deleteError, deleteError?.message);

  const { data: goneProfile } = await admin
    .from('profiles')
    .select('id')
    .eq('id', ana.id);
  check('and the profile goes with it', goneProfile?.length === 0);

  const { count: auditRows } = await admin
    .from('audit_logs')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', ana.id);
  check(
    'while the audit trail survives, as it must',
    (auditRows ?? 0) > 0,
    'the record of what happened was erased with the content',
  );

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  process.exit(1);
});

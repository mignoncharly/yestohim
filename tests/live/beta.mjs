/**
 * Staff, the closed beta and the metrics, against a live Supabase project.
 *
 * The interesting question in this phase is not whether a moderator can work.
 * It is whether the first privilege in the schema that is not "you wrote this"
 * stays inside its lines: no reading closed cases, no reading unreported
 * content, no self-appointment, no guest list, and a log entry for every look.
 *
 * Run with:  node tests/live/beta.mjs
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
  author: { email: `beta-author-${stamp}@example.com` },
  nosy: { email: `beta-nosy-${stamp}@example.com` },
  mod: { email: `beta-mod-${stamp}@example.com` },
  boss: { email: `beta-boss-${stamp}@example.com` },
  uninvited: { email: `beta-uninvited-${stamp}@example.com` },
};
const created = [];

async function signIn(person) {
  const { data } = await anon.auth.signInWithPassword({
    email: person.email,
    password: PASSWORD,
  });
  return createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
  });
}

async function main() {
  for (const [name, person] of Object.entries(people)) {
    if (name !== 'uninvited') {
      await admin.from('beta_invitations').insert({ email: person.email });
    }
    const { data, error } = await admin.auth.admin.createUser({
      email: person.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: name[0].toUpperCase() + name.slice(1) },
    });
    if (error) throw new Error(`${name}: ${error.message}`);
    person.id = data.user.id;
    created.push(person.id);
    await admin
      .from('profiles')
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', person.id);
    person.db = await signIn(person);
  }
  const { author, nosy, mod, boss, uninvited } = people;

  await admin.from('platform_staff').insert([
    { profile_id: mod.id, role: 'moderator' },
    { profile_id: boss.id, role: 'admin' },
  ]);

  console.log('\n— the closed beta —');
  const { data: invitedIn } = await author.db.rpc('has_beta_access');
  check('an invited address is admitted', invitedIn === true, String(invitedIn));

  const { data: uninvitedIn } = await uninvited.db.rpc('has_beta_access');
  check('an uninvited one is not', uninvitedIn === false, String(uninvitedIn));

  const { data: claim } = await admin
    .from('beta_invitations')
    .select('claimed_by, claimed_at')
    .eq('email', author.email)
    .single();
  check(
    'arriving claims the invitation',
    claim?.claimed_by === author.id && Boolean(claim?.claimed_at),
    JSON.stringify(claim),
  );

  const { data: list } = await nosy.db.from('beta_invitations').select('email');
  check('nobody can read the guest list', (list ?? []).length === 0);

  const { error: selfInvite } = await uninvited.db
    .from('beta_invitations')
    .insert({ email: uninvited.email });
  check('nor add themselves to it', Boolean(selfInvite), 'the insert was allowed');

  const { error: flipSwitch } = await nosy.db
    .from('platform_settings')
    .update({ closed_beta: false })
    .eq('id', true);
  const { data: stillClosed } = await nosy.db
    .from('platform_settings')
    .select('closed_beta')
    .single();
  check(
    'and nobody ends the beta from a client',
    Boolean(flipSwitch) || stillClosed?.closed_beta === true,
    'the switch was flipped',
  );

  console.log('\n— staff —');
  const { data: nosyIsStaff } = await nosy.db.rpc('is_platform_staff', { p_role: null });
  check('an ordinary account is not staff', nosyIsStaff === false, String(nosyIsStaff));

  const { error: selfPromote } = await nosy.db
    .from('platform_staff')
    .insert({ profile_id: nosy.id, role: 'admin' });
  check('and cannot make itself staff', Boolean(selfPromote), 'the insert was allowed');

  const { data: modIsStaff } = await mod.db.rpc('is_platform_staff', { p_role: 'moderator' });
  check('a moderator is', modIsStaff === true);

  const { data: modIsAdmin } = await mod.db.rpc('is_platform_staff', { p_role: 'admin' });
  check('but is not an administrator', modIsAdmin === false, String(modIsAdmin));

  const { data: bossIsMod } = await boss.db.rpc('is_platform_staff', { p_role: 'moderator' });
  check('while an administrator satisfies any role', bossIsMod === true);

  console.log('\n— a case, and what a moderator may do with it —');
  const { data: story } = await author.db
    .from('impacts')
    .insert({
      author_id: author.id,
      title: 'Eine öffentliche Geschichte',
      story: 'Der Text, den jemand meldet, damit es einen Fall zu prüfen gibt.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();

  const { data: privateStory } = await author.db
    .from('impacts')
    .insert({
      author_id: author.id,
      title: 'Etwas Privates',
      story: 'Nichts hiervon geht die Moderation etwas an.',
      visibility: 'private',
      status: 'published',
    })
    .select('id')
    .single();

  await nosy.db.rpc('file_report', {
    p_entity_type: 'impact',
    p_entity_id: story.id,
    p_reason: 'spam',
    p_details: 'Das ist Werbung.',
  });

  const { data: nosyQueue } = await nosy.db
    .from('moderation_cases')
    .select('id')
    .eq('entity_id', story.id);
  check('the reporter cannot watch the queue', (nosyQueue ?? []).length === 0);

  const { data: modQueue } = await mod.db
    .from('moderation_cases')
    .select('id, status')
    .eq('entity_id', story.id);
  check('the moderator can', modQueue?.length === 1, JSON.stringify(modQueue));

  const caseId = modQueue?.[0]?.id;

  const { data: hidden } = await mod.db
    .from('impacts')
    .select('id')
    .eq('id', privateStory.id);
  check(
    'staff grants no read over unreported private content',
    (hidden ?? []).length === 0,
    'a moderator could read a private story',
  );

  const { count: beforeLook } = await admin
    .from('audit_logs')
    .select('id', { count: 'exact', head: true })
    .eq('event_type', 'moderation.subject_viewed')
    .eq('actor_id', mod.id);

  const { data: subject, error: subjectError } = await mod.db.rpc('moderation_case_subject', {
    p_case_id: caseId,
  });
  const row = Array.isArray(subject) ? subject[0] : subject;
  check(
    'and reads the reported content through the case',
    !subjectError && row?.body?.includes('damit es einen Fall'),
    subjectError?.message ?? JSON.stringify(row),
  );

  const { count: afterLook } = await admin
    .from('audit_logs')
    .select('id', { count: 'exact', head: true })
    .eq('event_type', 'moderation.subject_viewed')
    .eq('actor_id', mod.id);
  check('the look is written down', afterLook === beforeLook + 1, `${beforeLook} → ${afterLook}`);

  const { error: nosyLook } = await nosy.db.rpc('moderation_case_subject', {
    p_case_id: caseId,
  });
  check('a non-moderator cannot look through it', Boolean(nosyLook), 'the read was allowed');

  const { error: nosyDecide } = await nosy.db.rpc('resolve_moderation_case', {
    p_case_id: caseId,
    p_status: 'dismissed',
    p_action: 'none',
    p_resolution: 'Nichts zu sehen.',
  });
  check('nor decide it', Boolean(nosyDecide), 'the decision was allowed');

  const { error: directEdit } = await mod.db
    .from('moderation_cases')
    .update({ status: 'resolved' })
    .eq('id', caseId);
  const { data: untouched } = await mod.db
    .from('moderation_cases')
    .select('status')
    .eq('id', caseId)
    .single();
  check(
    'and the case cannot be edited around the function',
    Boolean(directEdit) || untouched?.status === 'open',
    'a client wrote to the case directly',
  );

  console.log('\n— the decision —');
  const { error: decideError } = await mod.db.rpc('resolve_moderation_case', {
    p_case_id: caseId,
    p_status: 'resolved',
    p_action: 'remove_content',
    p_resolution: 'Nach Prüfung entfernt.',
  });
  check('the moderator decides', !decideError, decideError?.message);

  const { data: removed } = await admin
    .from('impacts')
    .select('status')
    .eq('id', story.id)
    .single();
  check('the content is removed', removed?.status === 'removed', removed?.status);

  const { data: gone } = await nosy.db.from('impacts').select('id').eq('id', story.id);
  check('and stops being readable', (gone ?? []).length === 0);

  const { data: answered } = await admin
    .from('reports')
    .select('status')
    .eq('entity_id', story.id)
    .single();
  check('the report is answered with it', answered?.status === 'resolved', answered?.status);

  const { error: closedLook } = await mod.db.rpc('moderation_case_subject', {
    p_case_id: caseId,
  });
  check('a closed case is no longer a window', Boolean(closedLook), 'the read was allowed');

  console.log('\n— the numbers —');
  const window = {
    p_from: new Date(Date.now() - 86_400_000).toISOString(),
    p_to: new Date(Date.now() + 86_400_000).toISOString(),
  };

  const { data: nosyMetrics } = await nosy.db.rpc('product_metrics', window);
  check('an ordinary account gets no numbers', (nosyMetrics ?? []).length === 0);

  const { data: modMetrics } = await mod.db.rpc('product_metrics', window);
  check('nor does a moderator', (modMetrics ?? []).length === 0);

  const { data: bossMetrics } = await boss.db.rpc('product_metrics', window);
  check('an administrator does', (bossMetrics ?? []).length >= 17, `${bossMetrics?.length} rows`);

  const names = new Set((bossMetrics ?? []).map((row) => row.metric));
  check(
    'including both North Star numbers',
    names.has('resolved_needs') && names.has('meaningful_impact_actions'),
  );
  check(
    'and nothing about attention',
    ![...names].some((name) => /view|session|scroll|dwell|click/.test(name)),
    [...names].join(),
  );

  const signups = (bossMetrics ?? []).find((row) => row.metric === 'signup_completed')?.value ?? 0;
  check('signups are counted', signups >= 5, String(signups));

  const claimed = (bossMetrics ?? []).find((row) => row.metric === 'beta_claimed')?.value ?? 0;
  check('and beta reach is countable', claimed >= 1, String(claimed));

  // The operator script reads the same definition rather than counting rows a
  // second time in JavaScript, where the two would quietly drift apart.
  const { data: serviceMetrics } = await admin.rpc('product_metrics', window);
  check(
    'and the service role reads the same counts',
    (serviceMetrics ?? []).length === (bossMetrics ?? []).length,
    `${serviceMetrics?.length} vs ${bossMetrics?.length}`,
  );

  const { data: empty } = await boss.db.rpc('product_metrics', {
    p_from: new Date(Date.now() - 90 * 86_400_000).toISOString(),
    p_to: new Date(Date.now() - 60 * 86_400_000).toISOString(),
  });
  const oldSignups = (empty ?? []).find((row) => row.metric === 'signup_completed')?.value ?? -1;
  check('the window is respected', oldSignups === 0, String(oldSignups));

  const { data: loop } = await boss.db.rpc('loop_health', window);
  // Four in Phase 10, five since Phase 11 added `matched_offers_accepted`.
  // Asserted as a floor rather than an exact count, so adding a stage is not
  // a test failure in a suite that is not about stages.
  check('the loop reports its stages', (loop ?? []).length >= 4, `${loop?.length}`);
  check(
    'each with a denominator, and none over 100%',
    (loop ?? []).every((s) => s.denominator !== null && s.numerator <= s.denominator),
    JSON.stringify(loop),
  );

  console.log('\n— a moderator can still leave —');
  // The regression this guards: a resolved case names its reviewer, the
  // reviewer's account deletion nulls that column, and a table check that
  // re-validated the untouched row made the account undeletable. Moderating
  // something must not cost you the right to erase your account.
  const { error: modDelete } = await admin.auth.admin.deleteUser(mod.id);
  check(
    'deciding a case does not trap the moderator in the product',
    !modDelete,
    modDelete?.message,
  );
  created.splice(created.indexOf(mod.id), 1);

  const { data: orphaned } = await admin
    .from('moderation_cases')
    .select('status, reviewed_by')
    .eq('id', caseId)
    .maybeSingle();
  check(
    'and the decision survives them, unattributed',
    orphaned === null || (orphaned.status === 'resolved' && orphaned.reviewed_by === null),
    JSON.stringify(orphaned),
  );

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  await admin.from('beta_invitations').delete().like('email', `beta-%-${stamp}@example.com`);
  await admin.from('impacts').delete().in('id', [story.id, privateStory.id]);

  const { count: leftoverInvites } = await admin
    .from('beta_invitations')
    .select('id', { count: 'exact', head: true })
    .like('email', `beta-%-${stamp}@example.com`);
  check('no invitations outlive the test', leftoverInvites === 0);

  const { count: leftoverStaff } = await admin
    .from('platform_staff')
    .select('profile_id', { count: 'exact', head: true })
    .in('profile_id', [mod.id, boss.id]);
  check('deleting the accounts took their staff rows with them', leftoverStaff === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  await admin
    .from('beta_invitations')
    .delete()
    .like('email', `beta-%-${stamp}@example.com`)
    .catch(() => {});
  process.exit(1);
});

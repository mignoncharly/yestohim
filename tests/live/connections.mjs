/**
 * Connections, against a live Supabase project.
 *
 * The policy suite proves the rules against a replayed schema. This proves
 * them through the API a browser actually talks to — which is where a
 * `security definer` function that works in psql turns out to be ungranted, or
 * a policy that looks right turns out to be shadowed by an older one with a
 * different name.
 *
 * That last failure is not hypothetical: Phase 21 shipped a `drop policy` with
 * a name nobody had given the policy, which left the original in place beside
 * the replacement. Two SELECT policies are OR-ed, so a tightening would have
 * silently done nothing.
 *
 * Run with:  node tests/live/connections.mjs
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
const people = {
  asker: { email: `conn-asker-${stamp}@example.com` },
  helper: { email: `conn-helper-${stamp}@example.com` },
  stranger: { email: `conn-stranger-${stamp}@example.com` },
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
  }
  const { asker, helper, stranger } = people;

  console.log('\n— eligibility is earned, never requested —');

  const { data: cannot } = await asker.db.rpc('may_acknowledge_connection', {
    p_other_id: stranger.id,
  });
  check('a stranger cannot be acknowledged', cannot === false);

  const { error: refused } = await asker.db
    .from('connection_acknowledgements')
    .insert({ from_profile_id: asker.id, to_profile_id: stranger.id });
  check('and the insert is refused by policy', Boolean(refused), 'a stranger was acknowledged');

  const { data: status } = await asker.db.rpc('connection_status', {
    p_other_id: stranger.id,
  });
  check('with no control offered on screen', status === 'none', String(status));

  console.log('\n— help that finished is what earns it —');

  const { data: need } = await asker.db
    .from('needs')
    .insert({
      author_id: asker.id,
      title: `Begleitung zum Amt ${stamp}`,
      description: 'Zwei Seiten Formular und ich möchte nicht allein hin.',
      visibility: 'public',
      city: 'Mainz',
    })
    .select('id')
    .single();

  const { data: offer } = await helper.db
    .from('help_offers')
    .insert({ need_id: need.id, helper_id: helper.id, message: 'Ich komme mit.' })
    .select('id')
    .single();

  const { data: tooEarly } = await helper.db.rpc('may_acknowledge_connection', {
    p_other_id: asker.id,
  });
  check('an unfinished offer earns nothing', tooEarly === false);

  await asker.db.from('help_offers').update({ status: 'accepted' }).eq('id', offer.id);
  await helper.db.from('help_offers').update({ status: 'in_progress' }).eq('id', offer.id);
  await helper.db.from('help_offers').update({ status: 'completed' }).eq('id', offer.id);

  const { data: nowEligible } = await helper.db.rpc('may_acknowledge_connection', {
    p_other_id: asker.id,
  });
  check('completed help earns it', nowEligible === true);

  const { data: eligibleStatus } = await asker.db.rpc('connection_status', {
    p_other_id: helper.id,
  });
  check('and a control appears for both', eligibleStatus === 'eligible', String(eligibleStatus));

  console.log('\n— mutual, or it does not exist —');

  await asker.db
    .from('connection_acknowledgements')
    .insert({ from_profile_id: asker.id, to_profile_id: helper.id });

  const { data: halfway } = await asker.db.rpc('are_connected', {
    p_a: asker.id,
    p_b: helper.id,
  });
  check('one acknowledgement is not a connection', halfway === false);

  const { data: waiting } = await helper.db.rpc('pending_acknowledgements');
  check('the other person is shown something to answer', waiting?.length === 1);

  const { data: hidden } = await stranger.db.from('connection_acknowledgements').select('*');
  check(
    'and nobody else can see it',
    (hidden ?? []).length === 0,
    'an acknowledgement between two other people was readable',
  );

  await helper.db
    .from('connection_acknowledgements')
    .insert({ from_profile_id: helper.id, to_profile_id: asker.id });

  const { data: connected } = await helper.db.rpc('are_connected', {
    p_a: asker.id,
    p_b: helper.id,
  });
  check('the second one makes the connection', connected === true);

  const { data: mine } = await helper.db.rpc('my_connections');
  check('it appears in your own list', mine?.length === 1);
  check(
    'and the list carries people rather than a count',
    Object.keys(mine?.[0] ?? {}).every((key) => !key.includes('count')),
    JSON.stringify(mine?.[0]),
  );

  console.log('\n— the fifth privacy mode —');

  const { data: story, error: storyError } = await asker.db
    .from('impacts')
    .insert({
      author_id: asker.id,
      title: `Was an dem Tag passiert ist ${stamp}`,
      story: 'Nur für die Menschen, mit denen ich das durchgemacht habe.',
      visibility: 'connections',
      status: 'published',
      city: 'Mainz',
    })
    .select('id')
    .single();
  check('a connections-only story can be published', Boolean(story?.id), storyError?.message);

  const { data: connectionSees } = await helper.db
    .from('impacts')
    .select('id')
    .eq('id', story.id);
  check('a connection can read it', connectionSees?.length === 1);

  const { data: strangerSees } = await stranger.db
    .from('impacts')
    .select('id')
    .eq('id', story.id);
  check('a stranger cannot', strangerSees?.length === 0);

  const { data: signedOut } = await anon.from('impacts').select('id').eq('id', story.id);
  check('and neither can somebody signed out', (signedOut ?? []).length === 0);

  // The feed joins the source table under the reader's own policies, so this
  // needs no separate rule — which is exactly why it is worth checking.
  const { count: inFeed } = await stranger.db
    .from('activity_feed')
    .select('event_id', { count: 'exact', head: true })
    .eq('entity_id', story.id);
  check('nor does it reach a stranger’s feed', inFeed === 0, String(inFeed));

  console.log('\n— how it ends —');

  await asker.db
    .from('profile_blocks')
    .insert({ blocker_id: asker.id, blocked_id: helper.id });

  const { data: blocked } = await asker.db.rpc('are_connected', {
    p_a: asker.id,
    p_b: helper.id,
  });
  check('a block severs it', blocked === false);

  await asker.db
    .from('profile_blocks')
    .delete()
    .eq('blocker_id', asker.id)
    .eq('blocked_id', helper.id);

  const { data: restored } = await asker.db.rpc('are_connected', {
    p_a: asker.id,
    p_b: helper.id,
  });
  check('and unblocking restores it', restored === true);

  await helper.db
    .from('connection_acknowledgements')
    .delete()
    .eq('from_profile_id', helper.id)
    .eq('to_profile_id', asker.id);

  const { data: ended } = await asker.db.rpc('are_connected', {
    p_a: asker.id,
    p_b: helper.id,
  });
  check('withdrawing ends it', ended === false);

  const { data: goneAgain } = await helper.db.from('impacts').select('id').eq('id', story.id);
  check('and the story stops being readable at once', goneAgain?.length === 0);

  console.log('\n— a community is a group, not an audience —');

  const { error: communityRefused } = await asker.db.from('communities').insert({
    slug: `verbundene-${stamp}`,
    name: 'Verbundene',
    created_by: asker.id,
    visibility: 'connections',
  });
  check(
    'a community cannot be connections-visible',
    Boolean(communityRefused),
    'a community was made connections-visible',
  );

  console.log('\n— cleanup —');
  await admin.from('impacts').delete().eq('id', story.id);
  await admin.from('needs').delete().eq('id', need.id);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => undefined);
  await admin.from('beta_invitations').delete().like('email', `conn-%-${stamp}@example.com`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => undefined);
  process.exit(1);
});

/**
 * Communities and Invisible Heroes, against a live Supabase project.
 *
 * The claim worth proving is the awkward one: recognising somebody who is not
 * here means holding their name and email because a third party typed them.
 * This checks that doing so creates nothing about them that anyone can see —
 * no profile, no visible recognition, no readable row — until they arrive,
 * claim it, and say yes.
 *
 * Run with:  node tests/live/communities.mjs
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
  founder: { email: `com-founder-${stamp}@example.com` },
  joiner: { email: `com-joiner-${stamp}@example.com` },
  outsider: { email: `com-outsider-${stamp}@example.com` },
  hero: { email: `com-hero-${stamp}@example.com` },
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
  // The hero is created last, after the nomination, so the nomination is
  // genuinely about somebody with no account at the time it is written.
  for (const [name, person] of Object.entries(people)) {
    if (name === 'hero') continue;
    const { data, error } = await admin.auth.admin.createUser({
      email: person.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: name[0].toUpperCase() + name.slice(1) },
    });
    if (error) throw new Error(`${name}: ${error.message}`);
    person.id = data.user.id;
    created.push(data.user.id);

    // Phase 9 added an age floor: publishing to a public surface requires the
    // attestation a real signup collects. Setting it here keeps these suites
    // exercising the flow a person can actually perform.
    await admin
      .from('profiles')
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', data.user.id);
    person.db = await signIn(person);
  }

  const { founder, joiner, outsider, hero } = people;

  console.log('\n— founding a community —');
  const slug = `test-community-${stamp}`;
  const { data: community, error: communityError } = await founder.db
    .from('communities')
    .insert({
      slug,
      name: 'Parents in Herzberg',
      community_type: 'parents',
      city: 'Herzberg',
      visibility: 'public',
      join_policy: 'request',
      created_by: founder.id,
    })
    .select('id')
    .single();
  check('community created', !communityError, communityError?.message);

  const { data: founderMembership } = await founder.db
    .from('community_members')
    .select('role, state')
    .eq('community_id', community.id)
    .eq('profile_id', founder.id)
    .single();
  check(
    'the founder is automatically an admin of it',
    founderMembership?.role === 'admin' && founderMembership?.state === 'active',
    JSON.stringify(founderMembership),
  );

  console.log('\n— joining, and the permissions around it —');
  const { error: selfActive } = await joiner.db.from('community_members').insert({
    community_id: community.id,
    profile_id: joiner.id,
    role: 'member',
    state: 'active',
  });
  check('cannot self-join a request-only community as active', Boolean(selfActive));

  await joiner.db.from('community_members').insert({
    community_id: community.id,
    profile_id: joiner.id,
    role: 'member',
    state: 'pending',
  });

  const { error: selfApprove } = await joiner.db
    .from('community_members')
    .update({ state: 'active' })
    .eq('community_id', community.id)
    .eq('profile_id', joiner.id);
  check('a pending member cannot approve themselves', Boolean(selfApprove), 'guard allowed it');

  const { error: selfPromote } = await joiner.db
    .from('community_members')
    .update({ role: 'admin' })
    .eq('community_id', community.id)
    .eq('profile_id', joiner.id);
  check('a member cannot promote themselves', Boolean(selfPromote), 'guard allowed it');

  await founder.db
    .from('community_members')
    .update({ state: 'active' })
    .eq('community_id', community.id)
    .eq('profile_id', joiner.id);
  const { data: approved } = await founder.db
    .from('community_members')
    .select('state, joined_at')
    .eq('community_id', community.id)
    .eq('profile_id', joiner.id)
    .single();
  check(
    'a moderator can approve, and joined_at is stamped server-side',
    approved?.state === 'active' && Boolean(approved?.joined_at),
  );

  const { error: lastAdmin } = await founder.db
    .from('community_members')
    .update({ role: 'member' })
    .eq('community_id', community.id)
    .eq('profile_id', founder.id);
  check('the last administrator cannot be demoted', Boolean(lastAdmin), 'guard allowed it');

  console.log('\n— community figures are about impact —');
  const { data: story } = await founder.db
    .from('impacts')
    .insert({
      author_id: founder.id,
      title: 'Set up a homework table at the community centre',
      story: 'Four evenings a week there is now somewhere quiet for children to do homework.',
      community_id: community.id,
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();
  await founder.db.from('impact_beneficiaries').insert({
    impact_id: story.id,
    beneficiary_type: 'group',
    people_count: 12,
    is_anonymous: true,
  });

  const { data: summary } = await founder.db
    .from('community_impact_summary')
    .select('*')
    .eq('community_id', community.id)
    .single();
  check(
    'actions and people reached are counted',
    summary?.actions === 1 && summary?.people_reached === 12,
    JSON.stringify(summary),
  );
  check(
    'and nothing about attention or growth is',
    !Object.keys(summary ?? {}).some((k) =>
      ['views', 'followers', 'engagement', 'rank', 'score', 'growth', 'streak'].includes(k),
    ),
    Object.keys(summary ?? {}).join(),
  );

  console.log('\n— nominating somebody who is not here —');
  const { data: recognition } = await founder.db
    .from('recognitions')
    .insert({
      author_id: founder.id,
      recipient_profile_id: null,
      message:
        'She has run the Saturday breakfast for eleven years and nobody has ever written it down.',
      qualities: ['community_spirit'],
      visibility: 'public',
      status: 'published',
      consent_state: 'pending',
    })
    .select('id')
    .single();

  const { error: nominationError } = await founder.db.from('hero_nominations').insert({
    recognition_id: recognition.id,
    nominated_by: founder.id,
    nominee_name: 'Frau Sommer',
    nominee_email: hero.email,
  });
  check('the nomination is stored', !nominationError, nominationError?.message);

  const { count: profilesForHero } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('display_name', 'Frau Sommer');
  check('no profile was created for the nominated person', profilesForHero === 0);

  const { data: outsiderNominations } = await outsider.db.from('hero_nominations').select('id');
  check('an outsider cannot read the nomination', outsiderNominations?.length === 0);

  const { data: outsiderRecognition } = await outsider.db
    .from('recognitions')
    .select('id')
    .eq('id', recognition.id);
  check('nor the recognition it belongs to', outsiderRecognition?.length === 0);

  const { data: joinerNominations } = await joiner.db
    .from('hero_nominations')
    .select('nominee_email');
  check(
    'not even a fellow member — the address is nobody else’s business',
    joinerNominations?.length === 0,
  );

  console.log('\n— the person arrives —');
  const { data: heroUser } = await admin.auth.admin.createUser({
    email: hero.email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: 'Frau Sommer' },
  });
  hero.id = heroUser.user.id;
  created.push(hero.id);
  await admin
    .from('profiles')
    .update({ age_confirmed_at: new Date().toISOString() })
    .eq('id', hero.id);
  hero.db = await signIn(hero);

  const { data: waiting } = await hero.db.rpc('pending_hero_nominations');
  check('they are told something is waiting', waiting === 1, String(waiting));

  const { data: beforeClaim } = await hero.db
    .from('recognitions')
    .select('id')
    .eq('id', recognition.id);
  check('but see nothing until they claim it', beforeClaim?.length === 0);

  const { data: claimed } = await hero.db.rpc('claim_hero_nominations');
  check('claiming finds exactly the one nomination', claimed === 1, String(claimed));

  const { data: afterClaim } = await hero.db
    .from('recognitions')
    .select('recipient_profile_id, consent_state')
    .eq('id', recognition.id)
    .single();
  check(
    'it is now addressed to them, still unconsented',
    afterClaim?.recipient_profile_id === hero.id && afterClaim?.consent_state === 'pending',
    JSON.stringify(afterClaim),
  );

  const { data: stillHidden } = await outsider.db
    .from('recognitions')
    .select('id')
    .eq('id', recognition.id);
  check('claiming alone publishes nothing', stillHidden?.length === 0);

  const { error: rewrite } = await hero.db
    .from('recognitions')
    .update({ message: 'Words I put in somebody else’s mouth.' })
    .eq('id', recognition.id);
  check('claiming grants no editing rights', Boolean(rewrite), 'guard allowed it');

  console.log('\n— consent is what publishes it —');
  await hero.db
    .from('recognitions')
    .update({ consent_state: 'granted' })
    .eq('id', recognition.id);

  const { data: nowVisible } = await outsider.db
    .from('recognitions')
    .select('id, message')
    .eq('id', recognition.id);
  check('only their yes makes it visible', nowVisible?.length === 1);

  const { data: reclaim } = await hero.db.rpc('claim_hero_nominations');
  check('claiming twice changes nothing', reclaim === 0, String(reclaim));

  const { data: wrongPerson } = await outsider.db.rpc('claim_hero_nominations');
  check('a different address claims nothing', wrongPerson === 0, String(wrongPerson));

  console.log('\n— withdrawal —');
  await hero.db
    .from('recognitions')
    .update({ consent_state: 'withdrawn' })
    .eq('id', recognition.id);
  const { data: afterWithdrawal } = await outsider.db
    .from('recognitions')
    .select('id')
    .eq('id', recognition.id);
  check('withdrawing takes it back out of view', afterWithdrawal?.length === 0);

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  await admin.from('communities').delete().eq('id', community.id);
  const { data: leftover } = await admin.from('hero_nominations').select('id');
  check('nothing of the nomination outlives the accounts', leftover?.length === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  process.exit(1);
});

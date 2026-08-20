/**
 * Need ↔ person matching, against a live Supabase project.
 *
 * The claim being tested is narrow and load-bearing: **matching changes the
 * order of things somebody could already find, and nothing else.** If that
 * holds, the feature cannot leak anything, because it never had access to
 * anything the reader did not already have. If it stops holding — one
 * `security definer`, one denormalised column — it leaks everything at once.
 *
 * Run with:  node tests/live/matching.mjs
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
  asker: { email: `match-asker-${stamp}@example.com`, city: 'Mainz' },
  helper: { email: `match-helper-${stamp}@example.com`, city: 'Mainz' },
  distant: { email: `match-distant-${stamp}@example.com`, city: 'Hamburg' },
  outsider: { email: `match-outsider-${stamp}@example.com`, city: 'Mainz' },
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

const matchFor = async (person, needId) => {
  const { data } = await person.db.rpc('needs_for_me', { p_limit: 50 });
  return (data ?? []).find((row) => row.need_id === needId) ?? null;
};

async function main() {
  for (const [name, person] of Object.entries(people)) {
    await admin.from('beta_invitations').insert({ email: person.email });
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
      .update({
        age_confirmed_at: new Date().toISOString(),
        city: person.city,
        region: person.city === 'Mainz' ? 'Rheinland-Pfalz' : 'Hamburg',
      })
      .eq('id', person.id);
    person.db = await signIn(person);
  }
  const { asker, helper, distant, outsider } = people;

  const { data: education } = await admin
    .from('impact_categories')
    .select('id')
    .eq('slug', 'education')
    .single();

  // Everything the matcher uses is declared by the person themselves.
  await helper.db.rpc('set_profile_languages', { p_codes: ['de', 'tr'] });
  await helper.db.rpc('set_profile_help_interests', { p_slugs: ['education'] });
  await distant.db.rpc('set_profile_languages', { p_codes: ['de'] });

  console.log('\n— a request the helper genuinely matches —');
  const { data: need } = await asker.db
    .from('needs')
    .insert({
      author_id: asker.id,
      title: 'Hilfe beim Schulanmeldeformular',
      description: 'Ich weiß nicht, welches Formular zuerst eingereicht werden muss.',
      category_id: education.id,
      city: 'Mainz',
      region: 'Rheinland-Pfalz',
      country_code: 'DE',
      language_codes: ['de', 'tr'],
      visibility: 'public',
      is_anonymous: true,
    })
    .select('id')
    .single();

  const match = await matchFor(helper, need.id);
  check('it is recommended to them', Boolean(match), 'no match returned');
  check(
    'the reasons name what actually matched',
    ['language', 'help_interest', 'same_city'].every((r) => match?.reasons?.includes(r)),
    JSON.stringify(match?.reasons),
  );

  const allowed = ['language', 'help_interest', 'same_city', 'same_region', 'remote', 'experience'];
  check(
    'and every reason is a fact about the viewer',
    (match?.reasons ?? []).every((r) => allowed.includes(r)),
    JSON.stringify(match?.reasons),
  );

  console.log('\n— what the recommendation does not carry —');
  const fields = Object.keys(match ?? {});
  check(
    'no author, no requester, nothing identifying',
    !fields.some((f) => /author|requester|profile|email|name/.test(f)),
    fields.join(),
  );
  check(
    'the anonymous asker is not named anywhere in it',
    !JSON.stringify(match ?? {}).includes(asker.id),
    'the requester id reached the match',
  );

  console.log('\n— one signal is a coincidence —');
  const distantMatch = await matchFor(distant, need.id);
  check(
    'sharing only a language produces no recommendation',
    distantMatch === null,
    JSON.stringify(distantMatch?.reasons),
  );

  console.log('\n— matching cannot widen what somebody sees —');
  const { data: community } = await outsider.db
    .from('communities')
    .insert({
      slug: `match-community-${stamp}`,
      name: 'Test',
      community_type: 'local',
      visibility: 'public',
      join_policy: 'request',
      created_by: outsider.id,
    })
    .select('id')
    .single();

  await admin.from('community_members').insert({
    community_id: community.id,
    profile_id: asker.id,
    role: 'member',
    state: 'active',
  });

  const { data: privateNeed } = await asker.db
    .from('needs')
    .insert({
      author_id: asker.id,
      title: 'Nur für die Gemeinschaft',
      description: 'Diese Anfrage geht ausdrücklich nur an Mitglieder dieser Gemeinschaft.',
      category_id: education.id,
      community_id: community.id,
      visibility: 'community',
      city: 'Mainz',
      region: 'Rheinland-Pfalz',
      country_code: 'DE',
      language_codes: ['de', 'tr'],
    })
    .select('id')
    .single();

  const hidden = await matchFor(helper, privateNeed.id);
  check(
    'a community-only request is not recommended to an outsider',
    hidden === null,
    'matching surfaced what RLS hides',
  );

  const { data: outsiderCanRead } = await helper.db
    .from('needs_public')
    .select('id')
    .eq('id', privateNeed.id);
  check('and they cannot read it directly either', (outsiderCanRead ?? []).length === 0);

  console.log('\n— your own request is not a job for you —');
  await asker.db.rpc('set_profile_languages', { p_codes: ['de'] });
  await asker.db.rpc('set_profile_help_interests', { p_slugs: ['education'] });
  const selfMatch = await matchFor(asker, need.id);
  check(
    'nobody is recommended their own anonymous request',
    selfMatch === null,
    'the masked author defeated the check',
  );

  console.log('\n— saying no —');
  await helper.db.rpc('dismiss_need_match', { p_need_id: need.id });
  const afterDismiss = await matchFor(helper, need.id);
  check('dismissing removes it', afterDismiss === null);

  const { data: askerSeesDismissals } = await asker.db
    .from('need_match_dismissals')
    .select('profile_id')
    .eq('need_id', need.id);
  check(
    'the requester is never told they were passed over',
    (askerSeesDismissals ?? []).length === 0,
    'the dismissal was visible to the asker',
  );

  console.log('\n— turning it off —');
  await admin.from('need_match_dismissals').delete().eq('profile_id', helper.id);
  const backAgain = await matchFor(helper, need.id);
  check('un-dismissing restores it', Boolean(backAgain));

  await helper.db.from('profiles').update({ matching_enabled: false }).eq('id', helper.id);
  const { data: offMatches } = await helper.db.rpc('needs_for_me', { p_limit: 50 });
  check('opting out stops matching entirely', (offMatches ?? []).length === 0);

  const { data: stillBrowsable } = await helper.db
    .from('needs_public')
    .select('id')
    .eq('id', need.id);
  check(
    'and changes nothing about what they can still browse',
    (stillBrowsable ?? []).length === 1,
    'opting out removed ordinary access',
  );

  await helper.db.from('profiles').update({ matching_enabled: true }).eq('id', helper.id);

  console.log('\n— matching is judged by help, not by clicks —');
  const { error: offerError } = await helper.db
    .from('help_offers')
    .insert({ need_id: need.id, helper_id: helper.id, from_match: true });
  check('an offer can record that it began from a match', !offerError, offerError?.message);

  const { data: recorded } = await admin
    .from('help_offers')
    .select('from_match')
    .eq('helper_id', helper.id)
    .single();
  check('and the flag is stored', recorded?.from_match === true);

  await admin.from('platform_staff').insert({ profile_id: outsider.id, role: 'admin' });
  const { data: loop } = await admin.rpc('loop_health', {
    p_from: new Date(Date.now() - 86_400_000).toISOString(),
    p_to: new Date(Date.now() + 86_400_000).toISOString(),
  });
  const stage = (loop ?? []).find((row) => row.stage === 'matched_offers_accepted');
  check('the loop reports what matches produced', Boolean(stage), JSON.stringify(loop));
  check(
    'as accepted offers over offers, never as clicks',
    stage?.denominator >= 1 && stage?.numerator === 0,
    JSON.stringify(stage),
  );

  await asker.db
    .from('help_offers')
    .update({ status: 'accepted' })
    .eq('need_id', need.id)
    .eq('helper_id', helper.id);

  const { data: loopAfter } = await admin.rpc('loop_health', {
    p_from: new Date(Date.now() - 86_400_000).toISOString(),
    p_to: new Date(Date.now() + 86_400_000).toISOString(),
  });
  const after = (loopAfter ?? []).find((row) => row.stage === 'matched_offers_accepted');
  check(
    'accepting the offer is what moves the number',
    after?.numerator === 1,
    JSON.stringify(after),
  );

  console.log('\n— experience is a signal, and it is their own —');
  // Completing help in a category is the only signal derived rather than
  // declared, and it is derived entirely from the helper's own finished work.
  await helper.db
    .from('help_offers')
    .update({ status: 'in_progress' })
    .eq('need_id', need.id)
    .eq('helper_id', helper.id);
  await helper.db
    .from('help_offers')
    .update({ status: 'completed' })
    .eq('need_id', need.id)
    .eq('helper_id', helper.id);

  const { data: second } = await asker.db
    .from('needs')
    .insert({
      author_id: asker.id,
      title: 'Noch ein Formular',
      description: 'Wieder etwas mit der Schule, wieder das gleiche Problem.',
      category_id: education.id,
      city: 'Mainz',
      region: 'Rheinland-Pfalz',
      country_code: 'DE',
      language_codes: ['de'],
      visibility: 'public',
    })
    .select('id')
    .single();

  const experienced = await matchFor(helper, second.id);
  check(
    'finishing something counts towards the next one',
    experienced?.reasons?.includes('experience'),
    JSON.stringify(experienced?.reasons),
  );

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  await admin.from('beta_invitations').delete().like('email', `match-%-${stamp}@example.com`);
  await admin.from('communities').delete().eq('id', community.id);

  const { count: leftover } = await admin
    .from('need_match_dismissals')
    .select('need_id', { count: 'exact', head: true })
    .in('need_id', [need.id, privateNeed.id, second.id]);
  check('deleting the accounts took their dismissals with them', leftover === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  await admin
    .from('beta_invitations')
    .delete()
    .like('email', `match-%-${stamp}@example.com`)
    .catch(() => {});
  process.exit(1);
});

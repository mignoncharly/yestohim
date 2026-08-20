/**
 * Footprint, Year of Impact and the shared card, against a live Supabase
 * project.
 *
 * This is the phase that accumulates, so it is the phase that could produce
 * the score every earlier one refused. Two things are checked hardest:
 *
 *   1. **The arithmetic is honest.** Direct and indirect reach must not
 *      double-count, and a story reachable by two routes is one story.
 *
 *   2. **The shared card leaks nothing.** It is the only `security definer`
 *      function in the phase and the only surface a stranger can open, so it
 *      must contain figures and nothing that identifies anybody — computed
 *      from exactly the stories that stranger could already read one by one.
 *
 * Run with:  node tests/live/footprint.mjs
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
const YEAR = new Date().getFullYear();
const people = {
  karl: { email: `fp-karl-${stamp}@example.com` },
  bea: { email: `fp-bea-${stamp}@example.com` },
  cem: { email: `fp-cem-${stamp}@example.com` },
  nosy: { email: `fp-nosy-${stamp}@example.com` },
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

async function story(person, title, text, city, count, month, visibility = 'public') {
  const { data } = await person.db
    .from('impacts')
    .insert({
      author_id: person.id,
      title,
      story: text,
      city,
      visibility,
      status: 'published',
      happened_on: `${YEAR}-${String(month).padStart(2, '0')}-04`,
    })
    .select('id')
    .single();
  await person.db.from('impact_beneficiaries').insert({
    impact_id: data.id,
    beneficiary_type: 'group',
    people_count: count,
    is_anonymous: true,
  });
  return data.id;
}

const footprint = async (person, subject) => {
  const { data } = await person.db.rpc('impact_footprint', { p_profile_id: subject });
  return Object.fromEntries((data ?? []).map((row) => [row.dimension, row]));
};

const ripple = async (person, subject) => {
  const { data } = await person.db.rpc('person_ripple', { p_profile_id: subject });
  return Array.isArray(data) ? data[0] : data;
};

const year = async (person, y = YEAR) => {
  const { data } = await person.db.rpc('year_of_impact', { p_year: y });
  return Object.fromEntries((data ?? []).map((row) => [row.metric, row.value]));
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
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', person.id);
    person.db = await signIn(person);
  }
  const { karl, bea, cem, nosy } = people;

  console.log('\n— the chain —');
  const herzberg = await story(karl, 'Ein Hausaufgabentisch', 'Vier Abende die Woche.', 'Herzberg', 7, 3);
  const second = await story(karl, 'Ein zweiter Abend', 'Wir haben ausgeweitet.', 'Herzberg', 5, 7);
  const hamburg = await story(bea, 'Tisch in Hamburg', 'Wir haben es übernommen.', 'Hamburg', 20, 5);
  await bea.db.from('impact_replications').insert({
    source_impact_id: herzberg,
    replica_impact_id: hamburg,
    declared_by: bea.id,
    status: 'completed',
  });
  const berlin = await story(cem, 'Tisch in Berlin', 'Wir haben von Hamburg gehört.', 'Berlin', 11, 9);
  await cem.db.from('impact_replications').insert({
    source_impact_id: hamburg,
    replica_impact_id: berlin,
    declared_by: cem.id,
    status: 'completed',
  });

  const karlRipple = await ripple(karl, karl.id);
  check('direct reach is their own beneficiaries', karlRipple?.direct_people === 12,
    String(karlRipple?.direct_people));
  check('indirect reach is everything downstream', karlRipple?.indirect_people === 31,
    String(karlRipple?.indirect_people));
  check('and the initiatives are counted', karlRipple?.replicated_initiatives === 2,
    String(karlRipple?.replicated_initiatives));

  console.log('\n— nothing is double-counted —');
  await cem.db.from('impact_relations').insert({
    parent_impact_id: herzberg,
    child_impact_id: berlin,
    relation_type: 'inspiration',
    created_by: cem.id,
  });
  const twoRoutes = await ripple(karl, karl.id);
  check('a story reachable two ways is still one story',
    twoRoutes?.indirect_people === 31, String(twoRoutes?.indirect_people));
  check('and so are the initiatives',
    twoRoutes?.replicated_initiatives === 2, String(twoRoutes?.replicated_initiatives));

  await karl.db.from('impact_relations').insert({
    parent_impact_id: herzberg,
    child_impact_id: second,
    relation_type: 'continuation',
    created_by: karl.id,
  });
  const ownWork = await ripple(karl, karl.id);
  check('your own work is not your own indirect reach',
    ownWork?.indirect_people === 31, String(ownWork?.indirect_people));

  console.log('\n— the footprint has no total —');
  const fp = await footprint(karl, karl.id);
  check('it is five dimensions', Object.keys(fp).length === 5, Object.keys(fp).join());
  check('in units that cannot be added',
    new Set(Object.values(fp).map((d) => d.unit)).size >= 4,
    [...new Set(Object.values(fp).map((d) => d.unit))].join());
  check('there is no total, score or level',
    !Object.keys(fp).some((k) => /total|score|level|rank|points/.test(k)),
    Object.keys(fp).join());
  check('consistency counts months, not an unbroken run',
    fp.consistency?.value === 2, String(fp.consistency?.value));
  check('direct impact includes their beneficiaries',
    fp.direct_impact?.value === 12, String(fp.direct_impact?.value));

  console.log('\n— a footprint depends on who is asking —');
  await bea.db.from('impacts').update({ visibility: 'private' }).eq('id', hamburg);

  const strangerRipple = await ripple(nosy, karl.id);
  check('a stranger counts only what they can see',
    strangerRipple?.replicated_initiatives === 1,
    String(strangerRipple?.replicated_initiatives));
  check('so the same figure differs by reader, and cannot be a rank',
    strangerRipple?.indirect_people === 11,
    String(strangerRipple?.indirect_people));

  console.log('\n— the graph stops at the boundary —');
  const { data: strangerGraph } = await nosy.db.rpc('impact_graph', {
    p_impact_id: herzberg,
    p_depth: 4,
  });
  check('a private node is absent from the graph',
    !(strangerGraph ?? []).some((n) => n.title?.includes('Hamburg')),
    JSON.stringify((strangerGraph ?? []).map((n) => n.title)));
  check('and there is no placeholder box in its place',
    (strangerGraph ?? []).every((n) => n.title !== null));

  await bea.db.from('impacts').update({ visibility: 'public' }).eq('id', hamburg);

  console.log('\n— your year is yours —');
  const mine = await year(karl);
  check('it counts their own work', mine.people_directly_helped === 12,
    String(mine.people_directly_helped));
  check('without double-counting downstream', mine.people_reached_indirectly === 31,
    String(mine.people_reached_indirectly));
  check('and knows how many stories', mine.stories_documented === 2,
    String(mine.stories_documented));

  const theirs = await year(nosy);
  check('somebody else gets their own empty year, not Karl’s',
    theirs.people_directly_helped === 0, String(theirs.people_directly_helped));

  const earlier = await year(karl, YEAR - 3);
  check('and the year bounds what it counts', earlier.people_directly_helped === 0,
    String(earlier.people_directly_helped));

  console.log('\n— meaningful means somebody else did something —');
  const { data: byTaps } = await karl.db.rpc('meaningful_stories', { p_year: YEAR, p_limit: 5 });
  check('a replicated story is meaningful', (byTaps ?? []).length === 1,
    JSON.stringify((byTaps ?? []).map((s) => s.title)));

  for (const reaction of ['inspired_me', 'want_to_help']) {
    await nosy.db
      .from('impact_reactions')
      .insert({ impact_id: second, profile_id: nosy.id, reaction_type: reaction });
  }
  await bea.db
    .from('impact_reactions')
    .insert({ impact_id: second, profile_id: bea.id, reaction_type: 'inspired_me' });

  const { data: stillOne } = await karl.db.rpc('meaningful_stories', { p_year: YEAR, p_limit: 5 });
  check('three taps do not make a story meaningful', (stillOne ?? []).length === 1,
    String(stillOne?.length));

  const { data: recognition } = await bea.db
    .from('recognitions')
    .insert({
      author_id: bea.id,
      recipient_profile_id: karl.id,
      impact_id: second,
      message: 'Karl hat den zweiten Abend allein auf die Beine gestellt.',
      qualities: ['reliability'],
      visibility: 'public',
      status: 'published',
      consent_state: 'pending',
    })
    .select('id')
    .single();

  const { data: unconsented } = await karl.db.rpc('meaningful_stories', {
    p_year: YEAR,
    p_limit: 5,
  });
  check('a recognition awaiting consent counts for nothing',
    (unconsented ?? []).length === 1, String(unconsented?.length));

  await karl.db
    .from('recognitions')
    .update({ consent_state: 'granted' })
    .eq('id', recognition.id);

  const { data: consented } = await karl.db.rpc('meaningful_stories', {
    p_year: YEAR,
    p_limit: 5,
  });
  check('once they agree, it does', (consented ?? []).length === 2, String(consented?.length));

  console.log('\n— sharing a year —');
  const privateStory = await story(karl, 'Etwas Privates', 'Nichts davon gehört auf eine Karte.',
    'Herzberg', 500, 4, 'private');

  const { data: shareRow, error: shareError } = await karl.db
    .from('year_shares')
    .insert({ profile_id: karl.id, year: YEAR })
    .select('token')
    .single();
  check('a year can be shared', !shareError && Boolean(shareRow?.token), shareError?.message);

  const { data: card } = await anon.rpc('shared_year', { p_token: shareRow.token });
  const figures = Object.fromEntries((card ?? []).map((row) => [row.metric, row.value]));
  check('a signed-out stranger can open the link', (card ?? []).length > 0);
  check('and the private story is not in the figures',
    figures.people_directly_helped === 12, String(figures.people_directly_helped));
  check('nor counted among the stories',
    figures.stories_documented === 2, String(figures.stories_documented));

  const cardText = JSON.stringify(card ?? []);
  check('the card carries no name, id or title',
    !cardText.includes(karl.id) && !cardText.includes('Karl') &&
      !cardText.includes('Hausaufgabentisch'),
    cardText.slice(0, 200));

  const { data: unknown } = await anon.rpc('shared_year', { p_token: 'not-a-real-token' });
  check('an unknown token returns nothing', (unknown ?? []).length === 0);

  console.log('\n— taking it back —');
  await karl.db
    .from('year_shares')
    .update({ revoked_at: new Date().toISOString() })
    .eq('profile_id', karl.id)
    .eq('year', YEAR);

  const { data: revoked } = await anon.rpc('shared_year', { p_token: shareRow.token });
  check('a revoked link stops working at once', (revoked ?? []).length === 0);

  const { error: notMine } = await nosy.db
    .from('year_shares')
    .insert({ profile_id: karl.id, year: YEAR - 1 });
  check('nobody publishes another person’s year', Boolean(notMine), 'the insert was allowed');

  const { data: peeking } = await nosy.db.from('year_shares').select('token');
  check('nor reads their links', (peeking ?? []).length === 0);

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  await admin.from('beta_invitations').delete().like('email', `fp-%-${stamp}@example.com`);

  const { count: leftover } = await admin
    .from('year_shares')
    .select('year', { count: 'exact', head: true })
    .eq('profile_id', karl.id);
  check('deleting the account took the share link with it', leftover === 0);

  const { count: leftoverStories } = await admin
    .from('impacts')
    .select('id', { count: 'exact', head: true })
    .in('id', [herzberg, second, privateStory]);
  check('and their stories', leftoverStories === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  await admin
    .from('beta_invitations')
    .delete()
    .like('email', `fp-%-${stamp}@example.com`)
    .catch(() => {});
  process.exit(1);
});

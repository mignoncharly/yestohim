/**
 * The feed, against a live Supabase project.
 *
 * The question this answers is not "does the feed work" but "can anything
 * reach it that should not". A feed is a projection over other people's
 * content, which makes it the single place where one careless denormalised
 * column exposes everything the policies were protecting.
 *
 * Run with:  node tests/live/feed.mjs
 * Creates and deletes three `@example.com` accounts, so point it at a
 * disposable project.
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
const people = {
  ada: { email: `feed-ada-${stamp}@example.com`, city: 'Mainz' },
  bo: { email: `feed-bo-${stamp}@example.com`, city: 'Mainz' },
  cy: { email: `feed-cy-${stamp}@example.com`, city: 'Hamburg' },
};
const PASSWORD = 'correct horse battery staple';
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
    created.push(data.user.id);

    // Phase 9 added an age floor: publishing to a public surface requires the
    // attestation a real signup collects. Setting it here keeps these suites
    // exercising the flow a person can actually perform.
    await admin
      .from('profiles')
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', data.user.id);

    await admin.from('profiles').update({ city: person.city }).eq('id', person.id);

    const { data: session } = await anon.auth.signInWithPassword({
      email: person.email,
      password: PASSWORD,
    });
    person.db = createClient(URL, ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
    });
  }
  const { ada, bo, cy } = people;

  const { data: education } = await admin
    .from('impact_categories')
    .select('id')
    .eq('slug', 'education')
    .single();
  await ada.db.rpc('set_profile_interests', { p_slugs: ['education'] });

  console.log('\n— events come from domain moments —');
  const { data: draft } = await bo.db
    .from('impacts')
    .insert({
      author_id: bo.id,
      title: 'A story about school registration',
      story: 'We went through the forms together and got the registration in on time.',
      visibility: 'public',
      status: 'draft',
      city: 'Mainz',
      category_id: education.id,
    })
    .select('id')
    .single();

  const { count: draftEvents } = await admin
    .from('activity_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', draft.id);
  check('a draft emits nothing', draftEvents === 0);

  await bo.db.from('impacts').update({ status: 'published' }).eq('id', draft.id);
  const { count: publishedEvents } = await admin
    .from('activity_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', draft.id);
  check('publishing emits exactly one event', publishedEvents === 1);

  await bo.db.from('impacts').update({ status: 'draft' }).eq('id', draft.id);
  await bo.db.from('impacts').update({ status: 'published' }).eq('id', draft.id);
  const { count: afterRepublish } = await admin
    .from('activity_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', draft.id);
  check('republishing does not emit a second', afterRepublish === 1);

  console.log('\n— private content cannot reach the feed —');
  const { data: secret } = await bo.db
    .from('impacts')
    .insert({
      author_id: bo.id,
      title: 'Something private and identifying',
      story: 'A private matter that should never appear in anybody else’s feed.',
      visibility: 'private',
      status: 'published',
      city: 'Mainz',
    })
    .select('id')
    .single();

  const { data: adaFeed } = await ada.db.from('activity_feed').select('entity_id, title');
  check(
    'a private story is absent from another person’s feed',
    !adaFeed?.some((row) => row.entity_id === secret.id),
  );
  check(
    'and no fragment of its text leaked in',
    !adaFeed?.some((row) => (row.title ?? '').includes('private and identifying')),
  );

  const { data: adaEvents } = await ada.db
    .from('activity_events')
    .select('id')
    .eq('entity_id', secret.id);
  check('even the bare event row is invisible', adaEvents?.length === 0);

  const { data: boFeed } = await bo.db
    .from('activity_feed')
    .select('entity_id')
    .eq('entity_id', secret.id);
  check('while its author still sees it', boFeed?.length === 1);

  console.log('\n— anonymity survives the feed —');
  const { data: need } = await bo.db
    .from('needs')
    .insert({
      author_id: bo.id,
      title: 'Help understanding a school form',
      description: 'I do not know which of these forms I am supposed to hand in first.',
      visibility: 'public',
      is_anonymous: true,
      city: 'Mainz',
      category_id: education.id,
    })
    .select('id')
    .single();

  const { data: needRow } = await ada.db
    .from('activity_feed')
    .select('actor_id, title')
    .eq('entity_id', need.id)
    .single();
  check('the request reaches the feed', needRow?.title?.startsWith('Help understanding'));
  check('with its author masked', needRow?.actor_id === null);

  console.log('\n— relevance answers "does this concern me" —');
  const { data: adaRows } = await ada.db
    .from('activity_feed')
    .select('entity_id, relevance')
    .in('entity_id', [draft.id, need.id]);
  const { data: cyRows } = await cy.db
    .from('activity_feed')
    .select('entity_id, relevance')
    .in('entity_id', [draft.id, need.id]);

  const adaNeed = adaRows?.find((r) => r.entity_id === need.id)?.relevance ?? 0;
  const cyNeed = cyRows?.find((r) => r.entity_id === need.id)?.relevance ?? 0;
  check(
    'the same item ranks higher for someone nearby who shares the interest',
    adaNeed > cyNeed,
    `Ada ${adaNeed} vs Cy ${cyNeed}`,
  );

  const before = adaRows?.find((r) => r.entity_id === draft.id)?.relevance;

  console.log('\n— reactions are statements, not a score —');
  for (const reaction of ['helped_someone', 'inspired_me', 'want_to_help', 'replicated']) {
    await ada.db
      .from('impact_reactions')
      .insert({ impact_id: draft.id, profile_id: ada.id, reaction_type: reaction });
  }
  await cy.db
    .from('impact_reactions')
    .insert({ impact_id: draft.id, profile_id: cy.id, reaction_type: 'inspired_me' });

  const { data: after } = await ada.db
    .from('activity_feed')
    .select('relevance')
    .eq('entity_id', draft.id)
    .single();
  check('five reactions change relevance by nothing', after?.relevance === before,
    `${before} → ${after?.relevance}`);

  const { data: summary } = await ada.db
    .from('impact_reaction_summary')
    .select('*')
    .eq('impact_id', draft.id)
    .single();
  check(
    'the four types stay apart',
    summary?.helped_someone === 1 &&
      summary?.inspired_me === 2 &&
      summary?.want_to_help === 1 &&
      summary?.replicated === 1,
    JSON.stringify(summary),
  );
  check(
    'and there is no total to compare',
    !Object.keys(summary ?? {}).some((k) => ['total', 'count', 'score', 'likes'].includes(k)),
    Object.keys(summary ?? {}).join(),
  );

  const { error: forged } = await ada.db
    .from('activity_events')
    .insert({ event_type: 'impact.created', entity_type: 'impact', entity_id: secret.id });
  check('nobody can forge their way into the feed', Boolean(forged), 'insert was allowed');

  console.log('\n— local discovery stays coarse —');
  const { data: nearMainz } = await ada.db.rpc('needs_near', {
    p_city: 'Mainz',
    p_region: null,
    p_limit: 10,
  });
  check('a request in the same city is found', nearMainz?.some((n) => n.id === need.id));
  check('and it is still anonymous there', nearMainz?.find((n) => n.id === need.id)?.author_id === null);

  const { data: nearLisbon } = await ada.db.rpc('needs_near', {
    p_city: 'Lisbon',
    p_region: null,
    p_limit: 10,
  });
  check('nothing is invented somewhere else', !nearLisbon?.some((n) => n.id === need.id));

  console.log('\n— a resolved request is the thing worth surfacing —');
  const { data: story } = await bo.db
    .from('impacts')
    .insert({
      author_id: bo.id,
      title: 'Walked a neighbour through the registration',
      story: 'We went through each form together and posted it in time.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();
  await bo.db
    .from('needs')
    .update({ status: 'resolved', resolved_impact_id: story.id })
    .eq('id', need.id);

  const { data: resolvedEvent } = await ada.db
    .from('activity_feed')
    .select('event_type, relevance')
    .eq('entity_id', need.id)
    .eq('event_type', 'need.resolved')
    .maybeSingle();
  check('resolving emits its own event', resolvedEvent?.event_type === 'need.resolved');

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  const { count: leftover } = await admin
    .from('activity_events')
    .select('id', { count: 'exact', head: true })
    .in('entity_id', [draft.id, secret.id, need.id, story.id]);
  check('deleting the accounts took their events with them', leftover === 0, `${leftover} left`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  process.exit(1);
});

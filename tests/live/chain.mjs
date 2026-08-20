/**
 * The Impact Chain and the Ripple, against a live Supabase project.
 *
 * Builds the roadmap's example — Herzberg → Hamburg → Berlin — and checks the
 * three things that make the chain worth trusting: it only contains real
 * documented actions, it cannot be made to loop, and it never reports a number
 * that includes something the reader is not allowed to see.
 *
 * Run with:  node tests/live/chain.mjs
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
  karl: { email: `chain-karl-${stamp}@example.com` },
  bea: { email: `chain-bea-${stamp}@example.com` },
  cem: { email: `chain-cem-${stamp}@example.com` },
  nosy: { email: `chain-nosy-${stamp}@example.com` },
};
const created = [];

async function story(person, title, text, city, people_count) {
  const { data } = await person.db
    .from('impacts')
    .insert({
      author_id: person.id,
      title,
      story: text,
      city,
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();
  await person.db.from('impact_beneficiaries').insert({
    impact_id: data.id,
    beneficiary_type: 'group',
    people_count,
    is_anonymous: true,
  });
  return data.id;
}

async function ripple(person, impactId) {
  const { data } = await person.db.rpc('impact_ripple', { p_impact_id: impactId });
  return Array.isArray(data) ? data[0] : data;
}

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

    // Phase 9 added an age floor: publishing to a public surface requires the
    // attestation a real signup collects. Setting it here keeps these suites
    // exercising the flow a person can actually perform.
    await admin
      .from('profiles')
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', person.id);
    const { data: session } = await anon.auth.signInWithPassword({
      email: person.email,
      password: PASSWORD,
    });
    person.db = createClient(URL, ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
    });
  }
  const { karl, bea, cem, nosy } = people;

  console.log('\n— an intention is not yet a link —');
  const herzberg = await story(
    karl,
    'A homework table at the community centre',
    'Four evenings a week there is now somewhere quiet for children to do homework.',
    'Herzberg',
    7,
  );

  await bea.db.from('impact_replications').insert({
    source_impact_id: herzberg,
    declared_by: bea.id,
    status: 'intent',
    note: 'We could do this in Hamburg.',
  });

  const { data: noChainYet } = await bea.db.rpc('impact_descendants', {
    p_impact_id: herzberg,
  });
  check('declaring an intention creates no lineage', (noChainYet ?? []).length === 0);

  const { count: noEventYet } = await admin
    .from('activity_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', herzberg)
    .eq('event_type', 'impact.replicated');
  check('and the feed does not yet say it spread', noEventYet === 0);

  console.log('\n— doing it makes the link —');
  const hamburg = await story(
    bea,
    'A homework table in Hamburg',
    'We copied the Herzberg idea and opened one in our own neighbourhood.',
    'Hamburg',
    20,
  );

  await bea.db
    .from('impact_replications')
    .update({ replica_impact_id: hamburg, status: 'completed' })
    .eq('source_impact_id', herzberg)
    .eq('declared_by', bea.id);

  const { data: oneLink } = await karl.db.rpc('impact_descendants', { p_impact_id: herzberg });
  check('pointing at the story creates the lineage', (oneLink ?? []).length === 1);

  const { count: nowSpread } = await admin
    .from('activity_events')
    .select('id', { count: 'exact', head: true })
    .eq('entity_id', herzberg)
    .eq('event_type', 'impact.replicated');
  check('and now the feed can say it spread', nowSpread === 1);

  const { error: notMine } = await cem.db.from('impact_replications').insert({
    source_impact_id: herzberg,
    declared_by: cem.id,
    replica_impact_id: hamburg,
    status: 'completed',
  });
  check('you can only point at a story you wrote', Boolean(notMine), 'trigger allowed it');

  console.log('\n— three generations —');
  const berlin = await story(
    cem,
    'A homework table in Berlin',
    'We heard about the Hamburg table and started one here.',
    'Berlin',
    11,
  );
  await cem.db.from('impact_replications').insert({
    source_impact_id: hamburg,
    declared_by: cem.id,
    replica_impact_id: berlin,
    status: 'completed',
  });

  const { data: chain } = await karl.db.rpc('impact_descendants', { p_impact_id: herzberg });
  check('the chain reaches three generations', (chain ?? []).length === 2);
  check(
    'with the far end at depth two',
    (chain ?? []).find((n) => n.impact_id === berlin)?.depth === 2,
  );

  const { data: up } = await cem.db.rpc('impact_ancestors', { p_impact_id: berlin });
  check('and it reads back upwards', (up ?? []).length === 2);

  console.log('\n— cycles —');
  const { error: selfParent } = await karl.db.from('impact_relations').insert({
    parent_impact_id: herzberg,
    child_impact_id: herzberg,
    relation_type: 'replication',
    created_by: karl.id,
  });
  check('a story cannot descend from itself', Boolean(selfParent));

  const { error: loop } = await karl.db.from('impact_relations').insert({
    parent_impact_id: berlin,
    child_impact_id: herzberg,
    relation_type: 'inspiration',
    created_by: karl.id,
  });
  check('a cycle in the lineage is rejected', Boolean(loop), 'the loop was allowed');

  const { error: takingCredit } = await karl.db.from('impact_relations').insert({
    parent_impact_id: herzberg,
    child_impact_id: berlin,
    relation_type: 'continuation',
    created_by: karl.id,
  });
  check(
    'you cannot declare what your own work inspired',
    Boolean(takingCredit),
    'credit could be taken rather than given',
  );

  console.log('\n— the Ripple, counted once —');
  await bea.db
    .from('impact_reactions')
    .insert({ impact_id: herzberg, profile_id: bea.id, reaction_type: 'inspired_me' });
  await bea.db
    .from('impact_reactions')
    .insert({ impact_id: herzberg, profile_id: bea.id, reaction_type: 'replicated' });

  const karlView = await ripple(karl, herzberg);
  check('direct reach is the story’s own beneficiaries', karlView?.direct_people === 7);
  check(
    'somebody who said three things is one inspired person',
    karlView?.inspired_people === 1,
    String(karlView?.inspired_people),
  );
  check('the initiatives it produced are counted', karlView?.replicated_initiatives === 2);
  check(
    'indirect reach is everything downstream',
    karlView?.indirect_people === 31,
    String(karlView?.indirect_people),
  );

  // A second route to Berlin, declared by Cem, must not double anything.
  await cem.db.from('impact_relations').insert({
    parent_impact_id: herzberg,
    child_impact_id: berlin,
    relation_type: 'inspiration',
    created_by: cem.id,
  });
  const afterSecondRoute = await ripple(karl, herzberg);
  check(
    'a story reachable two ways is still one story',
    afterSecondRoute?.replicated_initiatives === 2,
  );
  check('and its people are counted once', afterSecondRoute?.indirect_people === 31);

  console.log('\n— a private link ends the branch, it does not leak —');
  await bea.db.from('impacts').update({ visibility: 'private' }).eq('id', hamburg);

  const nosyView = await ripple(nosy, herzberg);
  check(
    'a stranger does not see the private story in the chain',
    (
      await nosy.db.rpc('impact_descendants', { p_impact_id: herzberg })
    ).data?.every((n) => n.impact_id !== hamburg),
  );
  check(
    'and their indirect count includes only what they can see',
    nosyView?.indirect_people === 11,
    String(nosyView?.indirect_people),
  );

  const beaView = await ripple(bea, herzberg);
  check(
    'while its author still counts the whole branch',
    beaView?.indirect_people === 31,
    String(beaView?.indirect_people),
  );

  const { data: stillCycles } = await nosy.db.rpc('impact_relation_would_cycle', {
    p_parent_id: berlin,
    p_child_id: herzberg,
  });
  check(
    'integrity still sees the link a stranger cannot',
    stillCycles === true,
    'the cycle check lost sight of a private node',
  );

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  const { count: leftover } = await admin
    .from('impact_relations')
    .select('id', { count: 'exact', head: true })
    .in('parent_impact_id', [herzberg, hamburg]);
  check('deleting the accounts took the lineage with them', leftover === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  process.exit(1);
});

/**
 * The Phase 4 exit criterion, end to end against a live Supabase project:
 *
 *     sign up → create Need → another user offers help → offer accepted
 *     → help in progress → Need resolved → Impact Story linked
 *     → Recognition created
 *
 * The Need is anonymous throughout, because the interesting question is not
 * whether the happy path works but whether the requester stays unidentifiable
 * while it does — through the listing, the offer, the conversation and the
 * resolution.
 *
 * Run with:  node tests/live/full-loop.mjs
 * Reads `.env.local`. Creates and deletes three `@example.com` accounts, so
 * point it at a disposable project.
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
  rita: { email: `loop-rita-${stamp}@example.com` },
  hugo: { email: `loop-hugo-${stamp}@example.com` },
  nosy: { email: `loop-nosy-${stamp}@example.com` },
};
const PASSWORD = 'correct horse battery staple';
const created = [];

async function main() {
  console.log('\n— sign up —');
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

    const { data: session } = await anon.auth.signInWithPassword({
      email: person.email,
      password: PASSWORD,
    });
    person.db = createClient(URL, ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${session.session.access_token}` } },
    });
  }
  check('three accounts signed up and signed in', created.length === 3);

  const { rita, hugo, nosy } = people;

  console.log('\n— create Need —');
  const { data: need, error: needError } = await rita.db
    .from('needs')
    .insert({
      author_id: rita.id,
      title: 'Help understanding the Kita registration forms',
      description: 'I have three weeks to register and I do not know which form goes where.',
      urgency: 'soon',
      city: 'Mainz',
      country_code: 'DE',
      language_codes: ['de', 'en'],
      visibility: 'public',
      is_anonymous: true,
    })
    .select('id, status')
    .single();
  check('need created and open', !needError && need?.status === 'open', needError?.message);

  const { data: listed } = await hugo.db
    .from('needs_public')
    .select('id, author_id, title')
    .eq('id', need.id)
    .single();
  check('the request is visible to others', listed?.title?.startsWith('Help understanding'));
  check('but the requester is not identifiable from it', listed?.author_id === null);

  console.log('\n— offer help —');
  const { error: selfOffer } = await rita.db
    .from('help_offers')
    .insert({ need_id: need.id, helper_id: rita.id });
  check('you cannot offer help on your own need', Boolean(selfOffer), 'insert guard allowed it');

  const { data: offer, error: offerError } = await hugo.db
    .from('help_offers')
    .insert({
      need_id: need.id,
      helper_id: hugo.id,
      message: 'I went through this last year and still have my notes.',
    })
    .select('id, status')
    .single();
  check('an offer starts as offered', !offerError && offer?.status === 'offered', offerError?.message);

  const { data: nosyOffers } = await nosy.db.from('help_offers').select('id').eq('need_id', need.id);
  check('an outsider sees no offers at all', nosyOffers?.length === 0);

  console.log('\n— offer accepted —');
  const { error: selfAccept } = await hugo.db
    .from('help_offers')
    .update({ status: 'accepted' })
    .eq('id', offer.id);
  check('a helper cannot accept their own offer', Boolean(selfAccept), 'trigger allowed it');

  const { error: skipAhead } = await rita.db
    .from('help_offers')
    .update({ status: 'completed' })
    .eq('id', offer.id);
  check('offered cannot jump to completed', Boolean(skipAhead), 'trigger allowed it');

  const { data: accepted, error: acceptError } = await rita.db
    .from('help_offers')
    .update({ status: 'accepted' })
    .eq('id', offer.id)
    .select('status, accepted_at')
    .single();
  check(
    'the requester accepts, and accepted_at is stamped server-side',
    !acceptError && accepted?.status === 'accepted' && Boolean(accepted?.accepted_at),
    acceptError?.message,
  );

  const { data: needAfterAccept } = await rita.db
    .from('needs')
    .select('status')
    .eq('id', need.id)
    .single();
  check('accepting moves the need to in_progress', needAfterAccept?.status === 'in_progress');

  console.log('\n— conversation —');
  await rita.db.from('need_messages').insert({
    need_id: need.id,
    help_offer_id: offer.id,
    author_id: rita.id,
    body: 'Thank you. Which form should I start with?',
  });
  await hugo.db.from('need_messages').insert({
    need_id: need.id,
    help_offer_id: offer.id,
    author_id: hugo.id,
    body: 'Start with the Anmeldung. I can send you a photo of mine.',
  });

  const { data: thread } = await hugo.db
    .from('need_messages_public')
    .select('author_id, from_requester, body')
    .eq('help_offer_id', offer.id)
    .order('created_at');
  check('both messages are in the thread', thread?.length === 2);

  const fromRita = thread?.find((m) => m.from_requester);
  check(
    'the anonymous requester stays masked in the conversation',
    fromRita?.author_id === null,
    'the helper could identify them from a reply',
  );
  const fromHugo = thread?.find((m) => !m.from_requester);
  check('the helper is not masked, being not anonymous', fromHugo?.author_id === hugo.id);

  const { data: nosyThread } = await nosy.db
    .from('need_messages_public')
    .select('id')
    .eq('help_offer_id', offer.id);
  check('an outsider sees none of the conversation', nosyThread?.length === 0);

  const { error: intrusion } = await nosy.db.from('need_messages').insert({
    need_id: need.id,
    help_offer_id: offer.id,
    author_id: nosy.id,
    body: 'What is this about?',
  });
  check('an outsider cannot post into it', Boolean(intrusion), 'policy allowed it');

  const { error: rewrite } = await hugo.db
    .from('need_messages')
    .update({ body: 'Something I never said.' })
    .eq('author_id', hugo.id);
  check('a message cannot be rewritten', Boolean(rewrite), 'trigger allowed it');

  console.log('\n— help in progress —');
  const { error: progressError } = await hugo.db
    .from('help_offers')
    .update({ status: 'in_progress' })
    .eq('id', offer.id);
  check('either party can record that work started', !progressError, progressError?.message);

  const { data: completed } = await hugo.db
    .from('help_offers')
    .update({ status: 'completed' })
    .eq('id', offer.id)
    .select('status, completed_at')
    .single();
  check(
    'and that it finished, with completed_at stamped',
    completed?.status === 'completed' && Boolean(completed?.completed_at),
  );

  console.log('\n— Impact Story —');
  const { data: story } = await hugo.db
    .from('impacts')
    .insert({
      author_id: hugo.id,
      title: 'Walked a neighbour through the Kita registration',
      story: 'We went through each form together and posted the registration in time.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();
  check('the helper documents what happened', Boolean(story?.id));

  const { data: outsiderStory } = await nosy.db
    .from('impacts')
    .insert({
      author_id: nosy.id,
      title: 'Something entirely unrelated',
      story: 'A story by somebody who had nothing to do with this request at all.',
      visibility: 'public',
      status: 'published',
    })
    .select('id')
    .single();

  console.log('\n— Need resolved —');
  const { error: noStory } = await rita.db
    .from('needs')
    .update({ status: 'resolved' })
    .eq('id', need.id);
  check('a need cannot be resolved with no story', Boolean(noStory), 'trigger allowed it');

  const { error: wrongStory } = await rita.db
    .from('needs')
    .update({ status: 'resolved', resolved_impact_id: outsiderStory.id })
    .eq('id', need.id);
  check(
    'nor with a story from someone who did not take part',
    Boolean(wrongStory),
    'trigger allowed it',
  );

  const { data: resolved, error: resolveError } = await rita.db
    .from('needs')
    .update({ status: 'resolved', resolved_impact_id: story.id })
    .eq('id', need.id)
    .select('status, resolved_at, resolved_impact_id')
    .single();
  check(
    'the helper’s story resolves the need',
    !resolveError && resolved?.status === 'resolved' && Boolean(resolved?.resolved_at),
    resolveError?.message,
  );
  check('and the need points at it', resolved?.resolved_impact_id === story.id);

  console.log('\n— Recognition —');
  const { data: recognition, error: recognitionError } = await rita.db
    .from('recognitions')
    .insert({
      author_id: rita.id,
      recipient_profile_id: hugo.id,
      impact_id: story.id,
      need_id: need.id,
      message: 'Hugo sat down with me and made the whole registration make sense.',
      qualities: ['helpfulness', 'knowledge'],
      visibility: 'public',
      status: 'published',
      consent_state: 'pending',
    })
    .select('id')
    .single();
  check('the requester recognises the helper', !recognitionError, recognitionError?.message);

  const { data: beforeConsent } = await nosy.db
    .from('recognitions')
    .select('id')
    .eq('id', recognition.id);
  check('invisible until the helper agrees', beforeConsent?.length === 0);

  await hugo.db
    .from('recognitions')
    .update({ consent_state: 'granted' })
    .eq('id', recognition.id);
  const { data: afterConsent } = await nosy.db
    .from('recognitions')
    .select('id, message')
    .eq('id', recognition.id);
  check('visible once they do', afterConsent?.length === 1);

  console.log('\n— the loop held its privacy —');
  const { data: finalNeed } = await nosy.db
    .from('needs_public')
    .select('author_id')
    .eq('id', need.id)
    .single();
  check(
    'the requester is still unidentifiable at the end of it',
    finalNeed?.author_id === null,
    'anonymity leaked somewhere in the workflow',
  );

  const { data: trail } = await admin
    .from('audit_logs')
    .select('event_type, from_state, to_state')
    .in('entity_id', [need.id, offer.id])
    .order('occurred_at');
  check(
    'every transition left an audit entry',
    (trail?.length ?? 0) >= 4,
    JSON.stringify(trail?.map((t) => `${t.from_state}→${t.to_state}`)),
  );

  console.log('\n— cleanup —');
  for (const id of created) await admin.auth.admin.deleteUser(id);
  const { data: leftover } = await admin.from('needs').select('id').eq('id', need.id);
  check('deleting the accounts took the request with them', leftover?.length === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  process.exit(1);
});

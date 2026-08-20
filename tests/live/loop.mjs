/**
 * End-to-end walk of the Need → Help → Impact → Recognition loop against a
 * live Supabase project.
 *
 * Everything goes through PostgREST, GoTrue and Storage exactly as the
 * application does: real sign-up, real sessions, real policies. The service
 * role appears only to create and delete the three test accounts and to read
 * the audit trail, which no client can.
 *
 * This exists because `npm run db:test` proves the policies against a local
 * PostgreSQL with a *stand-in* for Supabase's roles and grants. That harness is
 * deliberately more permissive than production, so it can prove a policy
 * refuses something but cannot prove the real project is configured the way the
 * migrations assume. This can.
 *
 * Run with:  node tests/live/loop.mjs
 * Reads credentials from `.env.local`. It creates and deletes three accounts
 * with `@example.com` addresses, so point it at a disposable project.
 */

import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../setup/env.mjs';

const env = loadEnv();

const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function client(accessToken) {
  return createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

const stamp = Date.now();
const people = {
  karl: { email: `e2e-karl-${stamp}@example.com`, password: 'correct horse battery staple' },
  mona: { email: `e2e-mona-${stamp}@example.com`, password: 'correct horse battery staple' },
  ines: { email: `e2e-ines-${stamp}@example.com`, password: 'correct horse battery staple' },
};

const created = [];

async function main() {
  console.log('\n— accounts —');
  for (const [name, person] of Object.entries(people)) {
    const { data, error } = await admin.auth.admin.createUser({
      email: person.email,
      password: person.password,
      email_confirm: true,
      user_metadata: { display_name: name[0].toUpperCase() + name.slice(1), preferred_locale: 'de' },
    });
    if (error) throw new Error(`createUser ${name}: ${error.message}`);
    person.id = data.user.id;
    created.push(data.user.id);

    // Phase 9 added an age floor: publishing to a public surface requires the
    // attestation a real signup collects. Setting it here keeps these suites
    // exercising the flow a person can actually perform.
    await admin
      .from('profiles')
      .update({ age_confirmed_at: new Date().toISOString() })
      .eq('id', data.user.id);
  }
  check('three accounts created', created.length === 3);

  // The handle_new_user() trigger should have made a profile for each.
  const { data: profiles } = await admin
    .from('profiles')
    .select('id, display_name, preferred_locale')
    .in('id', created);
  check(
    'trigger created one profile per account with metadata',
    profiles?.length === 3 && profiles.every((p) => p.display_name && p.preferred_locale === 'de'),
    JSON.stringify(profiles),
  );

  console.log('\n— sessions —');
  for (const [name, person] of Object.entries(people)) {
    const { data, error } = await anon.auth.signInWithPassword({
      email: person.email,
      password: person.password,
    });
    if (error) throw new Error(`signIn ${name}: ${error.message}`);
    person.token = data.session.access_token;
    person.db = client(person.token);
  }
  check('all three can sign in with the publishable key', Object.values(people).every((p) => p.token));

  const { karl, mona, ines } = people;

  console.log('\n— onboarding writes —');
  const { error: interestsError } = await karl.db.rpc('set_profile_interests', {
    p_slugs: ['education', 'integration', 'not_a_real_slug'],
  });
  check('set_profile_interests accepted', !interestsError, interestsError?.message);

  const { data: karlInterests } = await karl.db
    .from('profile_interests')
    .select('category_id')
    .eq('profile_id', karl.id);
  check('unknown slug silently dropped', karlInterests?.length === 2, JSON.stringify(karlInterests));

  const { error: modesError } = await karl.db.rpc('set_profile_contribution_modes', {
    p_modes: ['give_time', 'share_knowledge'],
  });
  check('set_profile_contribution_modes accepted', !modesError, modesError?.message);

  const { error: langError } = await karl.db.rpc('set_profile_languages', {
    p_codes: ['DE', 'uk', 'bad'],
  });
  const { data: langs } = await karl.db
    .from('profile_languages')
    .select('language_code')
    .eq('profile_id', karl.id);
  check(
    'languages normalised and filtered',
    !langError && langs?.map((l) => l.language_code.trim()).sort().join(',') === 'de,uk',
    JSON.stringify(langs),
  );

  const { error: crossWrite } = await mona.db
    .from('profile_interests')
    .insert({ profile_id: karl.id, category_id: karlInterests[0].category_id });
  check('cannot write another profile\'s interests', Boolean(crossWrite), 'RLS allowed it');

  await karl.db
    .from('profiles')
    .update({ onboarding_completed_at: new Date().toISOString(), display_name: 'Karl' })
    .eq('id', karl.id);

  console.log('\n— impact story —');
  const { data: impact, error: impactError } = await karl.db
    .from('impacts')
    .insert({
      author_id: karl.id,
      title: 'School registration for a newly arrived family',
      story: 'We sat down together and worked through the registration forms for the local school.',
      visibility: 'public',
      status: 'draft',
      beneficiary_disclosure: 'named',
    })
    .select('id, status, published_at, trust_state')
    .single();
  check('story created as a draft', !impactError && impact?.status === 'draft', impactError?.message);
  check('a new story is self_reported', impact?.trust_state === 'self_reported');

  const { data: hiddenDraft } = await ines.db.from('impacts').select('id').eq('id', impact.id);
  check('a draft is invisible to others', hiddenDraft?.length === 0);

  const { data: published } = await karl.db
    .from('impacts')
    .update({ status: 'published' })
    .eq('id', impact.id)
    .select('published_at')
    .single();
  check('publishing stamps published_at server-side', Boolean(published?.published_at));

  const { data: seenByStranger } = await ines.db.from('impacts').select('id').eq('id', impact.id);
  check('a published public story is visible to others', seenByStranger?.length === 1);

  const { data: seenByAnon } = await anon.from('impacts').select('id').eq('id', impact.id);
  check('and to a signed-out visitor', seenByAnon?.length === 1);

  console.log('\n— beneficiary and consent —');
  const { data: beneficiary, error: beneficiaryError } = await karl.db
    .from('impact_beneficiaries')
    .insert({
      impact_id: impact.id,
      beneficiary_type: 'family',
      beneficiary_profile_id: mona.id,
      is_anonymous: false,
      consent_state: 'pending',
    })
    .select('id')
    .single();
  check('beneficiary named, consent pending', !beneficiaryError, beneficiaryError?.message);

  const { error: anonIdentityError } = await karl.db.from('impact_beneficiaries').insert({
    impact_id: impact.id,
    beneficiary_type: 'individual',
    beneficiary_profile_id: ines.id,
    is_anonymous: true,
    consent_state: 'granted',
  });
  check('anonymous row cannot carry an identity', Boolean(anonIdentityError), 'constraint allowed it');

  const { error: authorConsentError } = await karl.db
    .from('impact_beneficiaries')
    .update({ consent_state: 'granted' })
    .eq('id', beneficiary.id);
  check('author cannot consent for the beneficiary', Boolean(authorConsentError), 'trigger allowed it');

  console.log('\n— confirmation —');
  const { error: selfConfirm } = await karl.db.rpc('confirm_impact', {
    p_impact_id: impact.id,
    p_state: 'beneficiary_confirmed',
  });
  check('author cannot confirm their own story', Boolean(selfConfirm), 'RPC allowed it');

  const { error: directWrite } = await karl.db
    .from('impacts')
    .update({ trust_state: 'beneficiary_confirmed' })
    .eq('id', impact.id);
  check('trust_state is not directly writable', Boolean(directWrite), 'guard trigger allowed it');

  const { error: strangerConfirm } = await ines.db.rpc('confirm_impact', {
    p_impact_id: impact.id,
    p_state: 'beneficiary_confirmed',
  });
  check('an unrelated user cannot confirm', Boolean(strangerConfirm), 'RPC allowed it');

  await mona.db
    .from('impact_beneficiaries')
    .update({ consent_state: 'granted' })
    .eq('id', beneficiary.id);
  const { data: consented } = await mona.db
    .from('impact_beneficiaries')
    .select('consent_state')
    .eq('id', beneficiary.id)
    .single();
  check('the named person can grant their own consent', consented?.consent_state === 'granted');

  const { data: confirmedState, error: confirmError } = await mona.db.rpc('confirm_impact', {
    p_impact_id: impact.id,
    p_state: 'beneficiary_confirmed',
  });
  check(
    'the consenting beneficiary can confirm',
    !confirmError && confirmedState === 'beneficiary_confirmed',
    confirmError?.message,
  );

  const { error: orgConfirm } = await mona.db.rpc('confirm_impact', {
    p_impact_id: impact.id,
    p_state: 'organization_confirmed',
  });
  check('organization_confirmed is unreachable', Boolean(orgConfirm), 'RPC allowed it');

  const { data: auditRows } = await admin
    .from('audit_logs')
    .select('event_type, to_state, actor_id')
    .eq('entity_id', impact.id)
    .eq('event_type', 'impact.trust_state.changed');
  check(
    'the confirmation is audited with the confirming user',
    auditRows?.some((r) => r.to_state === 'beneficiary_confirmed' && r.actor_id === mona.id),
    JSON.stringify(auditRows),
  );

  // Two acceptable outcomes, and the live project gives the stronger one:
  // Supabase grants no SELECT on this table at all, so a client gets 42501
  // rather than an empty result from RLS. Both mean unreadable.
  const auditByClient = await ines.db.from('audit_logs').select('id');
  check(
    'audit_logs unreadable by a client',
    auditByClient.error?.code === '42501' || auditByClient.data?.length === 0,
    JSON.stringify({ error: auditByClient.error?.code, rows: auditByClient.data?.length }),
  );

  console.log('\n— consent withdrawal —');
  await mona.db
    .from('impact_beneficiaries')
    .update({ consent_state: 'withdrawn' })
    .eq('id', beneficiary.id);

  const { data: strippedRow } = await admin
    .from('impact_beneficiaries')
    .select('beneficiary_profile_id, label, is_anonymous')
    .eq('id', beneficiary.id)
    .single();
  check(
    'withdrawal strips identity from the row',
    strippedRow?.beneficiary_profile_id === null &&
      strippedRow?.label === null &&
      strippedRow?.is_anonymous === true,
    JSON.stringify(strippedRow),
  );

  const { data: resetImpact } = await admin
    .from('impacts')
    .select('trust_state')
    .eq('id', impact.id)
    .single();
  check(
    'withdrawal resets the confirmation resting on it',
    resetImpact?.trust_state === 'self_reported',
    JSON.stringify(resetImpact),
  );

  console.log('\n— recognition —');
  const { data: recognition, error: recognitionError } = await mona.db
    .from('recognitions')
    .insert({
      author_id: mona.id,
      recipient_profile_id: karl.id,
      impact_id: impact.id,
      message: 'Karl helped me understand the German school registration process.',
      qualities: ['helpfulness', 'knowledge'],
      visibility: 'public',
      status: 'published',
      consent_state: 'pending',
    })
    .select('id')
    .single();
  check('recognition written', !recognitionError, recognitionError?.message);

  const { data: hiddenRecognition } = await ines.db
    .from('recognitions')
    .select('id')
    .eq('id', recognition.id);
  check('invisible to others before consent', hiddenRecognition?.length === 0);

  const { error: selfConsent } = await mona.db
    .from('recognitions')
    .update({ consent_state: 'granted' })
    .eq('id', recognition.id);
  check('author cannot consent on the recipient\'s behalf', Boolean(selfConsent), 'trigger allowed it');

  const { error: recipientEdit } = await karl.db
    .from('recognitions')
    .update({ message: 'Karl is wonderful, says Karl.' })
    .eq('id', recognition.id);
  check('recipient cannot rewrite the words', Boolean(recipientEdit), 'trigger allowed it');

  await karl.db.from('recognitions').update({ consent_state: 'granted' }).eq('id', recognition.id);
  const { data: visibleRecognition } = await ines.db
    .from('recognitions')
    .select('id, message')
    .eq('id', recognition.id);
  check('visible once the recipient agrees', visibleRecognition?.length === 1);

  const { error: selfRecognition } = await karl.db.from('recognitions').insert({
    author_id: karl.id,
    recipient_profile_id: karl.id,
    message: 'I am extremely helpful and everyone says so.',
    visibility: 'public',
  });
  check('self-recognition refused', Boolean(selfRecognition), 'constraint allowed it');

  console.log('\n— private story and media —');
  const { data: privateImpact } = await karl.db
    .from('impacts')
    .insert({
      author_id: karl.id,
      title: 'A quiet afternoon helping a neighbour',
      story: 'Something private that is nobody else\'s business at all.',
      visibility: 'private',
      status: 'published',
    })
    .select('id')
    .single();

  await karl.db.from('impact_media').insert({
    impact_id: privateImpact.id,
    storage_path: `${karl.id}/e2e-private.jpg`,
    mime_type: 'image/jpeg',
    byte_size: 2048,
    alt_text: 'A photograph',
  });

  const { data: privateSeen } = await ines.db.from('impacts').select('id').eq('id', privateImpact.id);
  check('a private story is invisible to others', privateSeen?.length === 0);

  const { data: privateMedia } = await ines.db
    .from('impact_media')
    .select('id')
    .eq('impact_id', privateImpact.id);
  check('and so are its photos', privateMedia?.length === 0);

  const { data: ownMedia } = await karl.db
    .from('impact_media')
    .select('id')
    .eq('impact_id', privateImpact.id);
  check('the author still sees their own photos', ownMedia?.length === 1);

  console.log('\n— storage —');
  const png = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
    (c) => c.charCodeAt(0),
  );
  const avatarPath = `${karl.id}/e2e-avatar.png`;
  const { error: uploadError } = await karl.db.storage
    .from('avatars')
    .upload(avatarPath, png, { contentType: 'image/png', upsert: true });
  check('owner can upload into their own avatar folder', !uploadError, uploadError?.message);

  const foreignPath = `${mona.id}/e2e-intruder.png`;
  const { error: foreignUpload } = await karl.db.storage
    .from('avatars')
    .upload(foreignPath, png, { contentType: 'image/png' });
  check('cannot upload into someone else\'s folder', Boolean(foreignUpload), 'storage policy allowed it');

  const mediaPath = `${karl.id}/e2e-media.png`;
  await karl.db.storage.from('impact-media').upload(mediaPath, png, { contentType: 'image/png' });
  const { data: strangerDownload } = await ines.db.storage.from('impact-media').download(mediaPath);
  check('private media is not directly downloadable by others', strangerDownload === null);

  const { data: signed } = await admin.storage.from('impact-media').createSignedUrl(mediaPath, 60);
  check('a signed URL can be minted server-side', Boolean(signed?.signedUrl));

  console.log('\n— cleanup —');
  await admin.storage.from('avatars').remove([avatarPath]);
  await admin.storage.from('impact-media').remove([mediaPath]);
  for (const id of created) {
    await admin.auth.admin.deleteUser(id);
  }
  const { data: leftover } = await admin.from('profiles').select('id').in('id', created);
  check('deleting the accounts cascaded the profiles away', leftover?.length === 0);

  const { data: leftoverImpacts } = await admin
    .from('impacts')
    .select('id')
    .in('id', [impact.id, privateImpact.id]);
  check('and their stories with them', leftoverImpacts?.length === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error('\nABORTED:', error.message);
  for (const id of created) {
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
  process.exit(1);
});

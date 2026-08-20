/**
 * Sharing and the public surface, against a live Supabase project.
 *
 * The exit criterion this covers is the one worth being careful about:
 * "private content never receives public OG/SEO payloads". A mistake here is
 * cached by search engines and chat apps that this codebase cannot ask to
 * forget, so the checks are written against three stories at once — one
 * genuinely shareable, one private, and one that is public but names somebody
 * who has not yet agreed to be named.
 *
 * Requires `npm run build && npx next start -p 3140`, and a `.env.local`
 * pointing at a disposable project.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { loadEnv } from '../setup/env.mjs';
import { execFileSync } from 'node:child_process';

const env = loadEnv();
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(URL_, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
// The rendered application. `run-live.mjs` starts one and points every
// suite at it through APP_BASE_URL; the fallback is the port this suite
// documented when each one expected its own server to be running already.
const BASE = env.APP_BASE_URL ?? 'http://localhost:3140';

let pass = 0, fail = 0;
const check = (n, c, d = '') => { if (c) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n}${d ? ` — ${d}` : ''}`); } };

const stamp = Date.now();
const email = `seo-${stamp}@example.com`;
const PASSWORD = 'correct horse battery staple';
// Phase 10 gates the product behind a closed beta in the app shell, so a
// fixture account needs an invitation before any signed-in page will render.
await admin.from('beta_invitations').insert({ email });

const { data: made } = await admin.auth.admin.createUser({
  email, password: PASSWORD, email_confirm: true,
  user_metadata: { display_name: 'Karl' },
});
const uid = made.user.id;

// Phase 9 added an age floor: publishing to a public surface requires the
// attestation a real signup collects.
await admin
  .from('profiles')
  .update({ age_confirmed_at: new Date().toISOString() })
  .eq('id', uid);

const { data: s } = await anon.auth.signInWithPassword({ email, password: PASSWORD });
const db = createClient(URL_, ANON, {
  auth: { persistSession: false },
  global: { headers: { Authorization: `Bearer ${s.session.access_token}` } },
});

function get(path) {
  const code = execFileSync('curl', ['-s', '-o', '/tmp/p.html', '-w', '%{http_code}', `${BASE}${path}`], { encoding: 'utf8' });
  return { code, body: readFileSync('/tmp/p.html', 'utf8') };
}

// A public, published story with a counted beneficiary.
const { data: pub } = await db.from('impacts').insert({
  author_id: uid, title: 'A homework table at the community centre',
  story: 'Four evenings a week there is now somewhere quiet for children to do homework.',
  city: 'Mainz', visibility: 'public', status: 'published',
}).select('id').single();
await db.from('impact_beneficiaries').insert({
  impact_id: pub.id, beneficiary_type: 'group', people_count: 18, is_anonymous: true,
});

// A private one, and a public one still awaiting a named beneficiary's consent.
const { data: priv } = await db.from('impacts').insert({
  author_id: uid, title: 'Something private', story: 'Nobody else has any business reading this one.',
  visibility: 'private', status: 'published',
}).select('id').single();

const { data: other } = await admin.auth.admin.createUser({
  email: `seo-other-${stamp}@example.com`, password: PASSWORD, email_confirm: true,
  user_metadata: { display_name: 'Mona' },
});
const { data: pending } = await db.from('impacts').insert({
  author_id: uid, title: 'A story naming somebody who has not answered yet',
  story: 'This one is public but names a person who has not yet agreed to be named.',
  visibility: 'public', status: 'published', beneficiary_disclosure: 'named',
}).select('id').single();
await db.from('impact_beneficiaries').insert({
  impact_id: pending.id, beneficiary_type: 'individual',
  beneficiary_profile_id: other.user.id, is_anonymous: false, consent_state: 'pending',
});

console.log('\n— the shareable story —');
let r = get(`/de/impact/${pub.id}`);
check('the page renders', r.code === '200');
check('it is indexable', !r.body.includes('name="robots" content="noindex'), 'noindex on a public story');
check('it carries a canonical URL', r.body.includes('rel="canonical"'));
check('it carries an Open Graph payload', r.body.includes('property="og:title"'));
check('it carries Schema.org data', r.body.includes('application/ld+json'));
check('the share card leads with the action', r.body.includes('18'), 'people-reached headline missing');

const ogMatch = r.body.match(/property="og:image"\s+content="([^"]+)"/);
check('an Open Graph image is declared', Boolean(ogMatch), 'no og:image');
if (ogMatch) {
  // The tag carries an absolute URL built from NEXT_PUBLIC_SITE_URL, which is
  // whatever the running app was configured with — not necessarily where
  // this suite can reach it. Swap the origin for the one we can fetch.
  const imgUrl = ogMatch[1].replace(/^https?:\/\/[^/]+/, BASE);
  const out = execFileSync('curl', ['-s', '-o', '/tmp/og.png', '-w', '%{http_code}|%{content_type}|%{size_download}', imgUrl], { encoding: 'utf8' });
  const [code, type, size] = out.split('|');
  check('and it renders as a real PNG', code === '200' && type.includes('image/png') && Number(size) > 5000, out);
}

console.log('\n— the private story —');
r = get(`/de/impact/${priv.id}`);
check('is a 404 to a signed-out visitor', r.code === '404');
check('and nothing about it reaches an Open Graph tag',
  !r.body.includes('Something private') && !r.body.includes('no business reading'),
  'the private story leaked into a link preview');
check('and no share image is offered for it', !r.body.includes(`/impact/${priv.id}/share-image`));

console.log('\n— the story awaiting consent —');
r = get(`/de/impact/${pending.id}`);
check('is readable, because it is public', r.code === '200');
check('but is not indexable', r.body.includes('noindex'), 'a story naming an unconsenting person was indexable');
check('and is not offered for sharing',
  !r.body.includes(`/impact/${pending.id}/share-image`),
  'a share image was advertised for a story awaiting consent');

// The route is directly addressable, so it re-checks rather than trusting the
// page not to link it.
{
  const out = execFileSync('curl', ['-s', '-o', '/tmp/og2.png', '-w', '%{http_code}',
    `${BASE}/de/impact/${pending.id}/share-image`], { encoding: 'utf8' });
  const bytes = readFileSync('/tmp/og2.png');
  check('and asking for its image directly yields the generic card',
    out === '200' && !bytes.includes(Buffer.from('has not answered')), out);
}

console.log('\n— the city page —');
r = get('/de/cities/mainz');
check('lists the public story', r.body.includes('homework table'));
check('and not the private one', !r.body.includes('Something private'));
check('with structured data', r.body.includes('ItemList'));

console.log('\n— cleanup —');
await admin.auth.admin.deleteUser(uid);
await admin.auth.admin.deleteUser(other.user.id);
await admin.from('beta_invitations').delete().eq('email', email);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

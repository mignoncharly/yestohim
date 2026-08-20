/**
 * Drives the rendered application against the live Supabase project.
 *
 * `loop.mjs` proves the database rules through the API. This proves the layer
 * above: that the proxy refreshes a session, that Server Components read it,
 * that guards redirect on real state, and that what reaches the HTML matches
 * what the policies allow.
 *
 * It builds the session cookie the way `@supabase/ssr` does — a base64 payload
 * chunked across `sb-<ref>-auth-token.N` — which is the only way to exercise
 * the server-rendered pages without a browser.
 *
 * Requires `npm run build && npx next start -p 3130`, and a `.env.local`
 * pointing at a disposable project. It creates and deletes one account.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { loadEnv } from '../setup/env.mjs';
import { execFileSync } from 'node:child_process';

const env = loadEnv();
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY, SVC = env.SUPABASE_SERVICE_ROLE_KEY;
const ref = new global.URL(URL_).hostname.split('.')[0];
const admin = createClient(URL_, SVC, { auth: { persistSession: false } });
const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
// The rendered application. `run-live.mjs` starts one and points every
// suite at it through APP_BASE_URL; the fallback is the port this suite
// documented when each one expected its own server to be running already.
const BASE = env.APP_BASE_URL ?? 'http://localhost:3130';

const email = `ui-${Date.now()}@example.com`;
const password = 'correct horse battery staple';

// Phase 10 put the product behind a closed beta, gated in the app shell rather
// than in any one page. A fixture account has to be on the guest list or every
// signed-in assertion below redirects to the waiting list.
await admin.from('beta_invitations').insert({ email });

const { data: made, error: makeErr } = await admin.auth.admin.createUser({
  email, password, email_confirm: true,
  user_metadata: { display_name: 'Ulla Testerin', preferred_locale: 'de' },
});
if (makeErr) throw makeErr;
const uid = made.user.id;

const { data: sess } = await anon.auth.signInWithPassword({ email, password });

// The cookie @supabase/ssr writes: base64-encoded session, chunked.
const raw = 'base64-' + Buffer.from(JSON.stringify(sess.session)).toString('base64');
const name = `sb-${ref}-auth-token`;
const CHUNK = 3180;
const cookies = [];
if (raw.length <= CHUNK) cookies.push(`${name}=${raw}`);
else for (let i = 0, n = 0; i < raw.length; i += CHUNK, n++) cookies.push(`${name}.${n}=${raw.slice(i, i + CHUNK)}`);
const header = cookies.join('; ');

function get(path) {
  const out = execFileSync('curl', ['-s', '-o', '/tmp/body.html', '-w', '%{http_code}|%{redirect_url}',
    '-H', `Cookie: ${header}`, `${BASE}${path}`], { encoding: 'utf8' });
  const [code, redirect] = out.split('|');
  return { code, redirect, body: readFileSync('/tmp/body.html', 'utf8') };
}

let pass = 0, fail = 0;
const check = (n, c, d = '') => { if (c) { pass++; console.log(`  PASS  ${n}`); } else { fail++; console.log(`  FAIL  ${n}${d ? ` — ${d}` : ''}`); } };

console.log('\n— authenticated server rendering —');
let r = get('/de/profile');
check('a signed-in, un-onboarded user is sent to onboarding', r.code === '307' && r.redirect.endsWith('/de/onboarding'), `${r.code} ${r.redirect}`);

r = get('/de/onboarding');
check('onboarding renders step 1', r.code === '200' && r.body.includes('Was ist dir wichtig?'), r.code);
check('and offers the live taxonomy from the database', r.body.includes('Bildung') && r.body.includes('Integration'), 'categories missing');

// Finish onboarding the way the last step does.
await admin.from('profiles').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', uid);

r = get('/de/profile');
check('the profile now renders for its owner', r.code === '200' && r.body.includes('Ulla Testerin'), `${r.code}`);
check('and shows the signed-in account menu, not a sign-in button', !r.body.includes('href="/de/sign-in"'), 'still showing sign-in');

r = get('/de/impact/new');
check('the story form is reachable when signed in', r.code === '200' && r.body.includes('Was ist passiert?'), r.code);
check('with the anonymity default already on', r.body.includes('Die Person anonym halten'), 'checkbox missing');

// Write a story through the database, then read it back through the app.
const { data: story } = await admin.from('impacts').insert({
  author_id: uid,
  title: 'Nachbarschaftshilfe beim Schulformular',
  story: 'Wir haben uns zusammengesetzt und das Anmeldeformular gemeinsam ausgefuellt.',
  visibility: 'public', status: 'published',
}).select('id').single();

r = get(`/de/impact/${story.id}`);
check('the story page renders from the live database', r.code === '200' && r.body.includes('Nachbarschaftshilfe beim Schulformular'), r.code);
check('and shows it as self-reported', r.body.includes('Selbst berichtet'), 'trust pill missing');
check('the author is offered no confirm control',
  !r.body.includes('value="beneficiary_confirmed"') && !r.body.includes('value=\\"beneficiary_confirmed\\"'),
  'a confirm form was rendered for the author');
check('the author is told why it is self-reported instead',
  r.body.includes('Das ist selbst berichtet'), 'explainer missing');

r = get('/de');
check('the home feed shows the published story', r.body.includes('Nachbarschaftshilfe beim Schulformular'));

// And to a signed-out visitor.
const outCode = execFileSync('curl', ['-s', '-o', '/tmp/anon.html', '-w', '%{http_code}', `${BASE}/de/impact/${story.id}`], { encoding: 'utf8' });
check('a public story is visible signed-out', outCode === '200' && readFileSync('/tmp/anon.html', 'utf8').includes('Nachbarschaftshilfe'), outCode);

// Now make it private and check the app 404s for a stranger.
await admin.from('impacts').update({ visibility: 'private' }).eq('id', story.id);
const privCode = execFileSync('curl', ['-s', '-o', '/tmp/priv.html', '-w', '%{http_code}', `${BASE}/de/impact/${story.id}`], { encoding: 'utf8' });
check('a private story 404s for a signed-out visitor', privCode === '404', privCode);

r = get(`/de/impact/${story.id}`);
check('but the author still sees it', r.code === '200', r.code);

await admin.auth.admin.deleteUser(uid);
await admin.from('beta_invitations').delete().eq('email', email);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);

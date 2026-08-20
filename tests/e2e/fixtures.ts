import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import { loadEnv } from '../setup/env.mjs';

/**
 * Accounts, sessions and cleanup for the end-to-end tests.
 *
 * Accounts are created with the service role rather than through the sign-up
 * form, for one reason: a real sign-up sends a confirmation email, and a suite
 * that waits for mail is a suite that fails for reasons unrelated to the
 * product. The sign-up form itself is covered by its own spec, which stops at
 * the point the email would be sent.
 */

// `.env.local` when it is there, the environment always, environment wins.
// CI has secrets and no file; a laptop usually has both. See tests/setup/env.mjs.
const env = loadEnv();

function required(name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Put it in .env.local or the environment — see docs/environments.md.`,
    );
  }
  return value;
}

export const SUPABASE_URL = required('NEXT_PUBLIC_SUPABASE_URL');
export const SUPABASE_ANON_KEY = required('NEXT_PUBLIC_SUPABASE_ANON_KEY');
export const PASSWORD = 'correct horse battery staple';

export const admin: SupabaseClient = createClient(
  SUPABASE_URL,
  required('SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false } },
);

export interface TestPerson {
  id: string;
  email: string;
  displayName: string;
}

const createdIds: string[] = [];

export async function createPerson(
  displayName: string,
  options: {
    city?: string;
    invited?: boolean;
    /**
     * Leave onboarding and the age attestation undone.
     *
     * Every fixture account used to arrive fully attested, which is why the
     * suite was green through the whole of Phase 9 while no real person could
     * publish anything: the one path nobody walked was the one everybody
     * walks. `onboarding.spec.ts` uses this; nothing else should.
     */
    raw?: boolean;
  } = {},
): Promise<TestPerson> {
  const email = `e2e-${displayName.toLowerCase()}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}@example.com`;

  // The closed beta gates the whole product, so a fixture account has to be on
  // the list unless the spec is specifically about not being on it.
  if (options.invited !== false) {
    await admin.from('beta_invitations').insert({ email });
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error) throw new Error(`${displayName}: ${error.message}`);

  const id = data.user.id;
  createdIds.push(id);

  // Onboarding and the age attestation are covered by their own spec. Every
  // other spec starts from an account that has already been through them,
  // because re-walking onboarding before each test would make the suite a test
  // of onboarding and nothing else.
  //
  // A `raw` account skips that shortcut entirely — no attestation, no
  // completion, no place — so at least one path through this file is the path
  // a stranger takes.
  if (!options.raw) {
    await admin
      .from('profiles')
      .update({
        age_confirmed_at: new Date().toISOString(),
        onboarding_completed_at: new Date().toISOString(),
        city: options.city ?? 'Mainz',
        country_code: 'DE',
      })
      .eq('id', id);
  }

  return { id, email, displayName };
}

export async function makeStaff(person: TestPerson, role: 'moderator' | 'admin' = 'moderator') {
  await admin.from('platform_staff').insert({ profile_id: person.id, role });
}

/**
 * Signs in by planting the session Supabase's browser client expects.
 *
 * Driving the sign-in form for every spec would test the sign-in form thirty
 * times and everything else once. The sign-in form has its own spec.
 */
export async function signIn(page: Page, person: TestPerson) {
  const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
  const { data, error } = await anon.auth.signInWithPassword({
    email: person.email,
    password: PASSWORD,
  });
  if (error || !data.session) throw new Error(`sign in ${person.displayName}: ${error?.message}`);

  const projectRef = new URL(SUPABASE_URL).hostname.split('.')[0];
  const name = `sb-${projectRef}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(data.session)).toString('base64url')}`;

  // Chunked the way @supabase/ssr writes it, so a long token does not silently
  // exceed the 4 KB cookie limit and produce a mystifying signed-out state.
  const chunks: { name: string; value: string }[] = [];
  const SIZE = 3180;
  if (value.length <= SIZE) {
    chunks.push({ name, value });
  } else {
    for (let i = 0; i * SIZE < value.length; i += 1) {
      chunks.push({ name: `${name}.${i}`, value: value.slice(i * SIZE, (i + 1) * SIZE) });
    }
  }

  const url = new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100');
  await page.context().addCookies(
    chunks.map((chunk) => ({
      name: chunk.name,
      value: chunk.value,
      domain: url.hostname,
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax' as const,
    })),
  );
}

export async function cleanUp() {
  const ids = createdIds.splice(0);

  // Cases first. A case outlives the content it is about — that is the point
  // of `on delete set null` — so a failed run leaves an open case in a shared
  // queue, and the next run's assertions find somebody else's rubbish.
  await admin.from('moderation_cases').delete().in('reported_by', ids);

  for (const id of ids) {
    await admin.auth.admin.deleteUser(id).catch(() => undefined);
  }
  await admin.from('beta_invitations').delete().like('email', 'e2e-%@example.com');
}

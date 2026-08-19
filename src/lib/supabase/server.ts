import 'server-only';

import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { requireSupabasePublicConfig } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * Server Supabase client, scoped to the current request's session.
 *
 * Still the anonymous key: server code gets no extra authority by virtue of
 * running on the server. RLS applies exactly as it does in the browser, so a
 * bug in a Server Component cannot leak a private story.
 */
export async function createClient() {
  const { url, anonKey } = requireSupabasePublicConfig();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only. The
          // middleware refreshes the session on every request, so ignoring
          // this is safe.
        }
      },
    },
  });
}

/**
 * The signed-in user, verified against the auth server.
 *
 * Always prefer this over reading the session from the cookie: the cookie is
 * client-supplied and can be tampered with, `getUser()` cannot.
 */
export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

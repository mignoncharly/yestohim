import { createServerClient } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured, requireSupabasePublicConfig } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * Refreshes the Supabase auth session on every request and writes the rotated
 * cookies onto the response that is about to be returned.
 *
 * Without this, an expired access token is only noticed inside a Server
 * Component — which cannot set cookies — and the user is silently signed out.
 *
 * No-ops when Supabase is not configured so that a freshly cloned repository
 * still serves the localized shell.
 */
export async function updateSession(
  request: NextRequest,
  response: NextResponse,
): Promise<NextResponse> {
  if (!isSupabaseConfigured()) {
    return response;
  }

  const { url, anonKey } = requireSupabasePublicConfig();

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Contacts the auth server; do not replace with getSession(), which trusts
  // the cookie contents.
  await supabase.auth.getUser();

  return response;
}

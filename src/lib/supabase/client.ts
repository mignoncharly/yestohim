'use client';

import { createBrowserClient } from '@supabase/ssr';
import { requireSupabasePublicConfig } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * Browser Supabase client.
 *
 * Uses the anonymous key, which is safe to ship: every table it can reach is
 * behind Row Level Security. Anything this client can read, an attacker with
 * the same key can read — which is exactly why the policies, not the queries,
 * are the security boundary.
 */
let browserClient: ReturnType<typeof createBrowserClient<Database>> | null = null;

export function createClient() {
  if (browserClient) return browserClient;
  const { url, anonKey } = requireSupabasePublicConfig();
  browserClient = createBrowserClient<Database>(url, anonKey);
  return browserClient;
}

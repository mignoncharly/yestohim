import 'server-only';

import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { requireSupabasePublicConfig, serverEnv } from '@/lib/env';
import type { Database } from '@/types/database';

/**
 * Service-role client. BYPASSES ROW LEVEL SECURITY.
 *
 * Legitimate uses are narrow and should stay that way:
 *  - GDPR data export and account deletion (Phase 9);
 *  - moderation tooling operating on another person's content (Phase 9);
 *  - issuing signed URLs after the caller has already been authorized;
 *  - maintenance scripts and integration-test fixtures.
 *
 * It must never be used to "make a query work". If a query fails under RLS,
 * the policy is wrong or the user genuinely lacks permission — reaching for
 * this client instead turns a database-enforced guarantee into a comment.
 *
 * The `server-only` import above makes importing this module from a Client
 * Component a build error, and an ESLint rule blocks it a second time.
 */
export function createAdminClient() {
  const { url } = requireSupabasePublicConfig();
  const { SUPABASE_SERVICE_ROLE_KEY } = serverEnv();

  return createSupabaseClient<Database>(url, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

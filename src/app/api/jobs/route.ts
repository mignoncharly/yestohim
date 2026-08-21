import { NextResponse, type NextRequest } from 'next/server';
import { drainScreeningQueue } from '@/lib/moderation/worker';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';

/**
 * The background jobs that need the application's own code.
 *
 * There are two mechanisms in this product for work that happens off the
 * request, and the split is deliberate rather than accidental:
 *
 *   * **Email** is a Supabase Edge Function. Its logic is a locale table and
 *     an HTTP POST, it holds no product rules, and it should keep working if
 *     this application is down — an outage is when somebody most needs to hear
 *     that their request was answered.
 *
 *   * **Screening** is here, because its rules are not trivial.
 *     `moderation/scope.ts` decides what may be sent to a third party at all,
 *     and `screen.ts` holds a prompt written specifically against this
 *     platform's false positives. Both are unit-tested. Porting them to Deno
 *     would mean two copies of the most consequential decision in the
 *     pipeline, and two copies drift.
 *
 * Invoked by a scheduler — `pg_cron` with `pg_net`, a platform cron, or
 * `npm run jobs:run` by hand. It authenticates its caller with a shared
 * secret rather than a session, because a cron job does not have one.
 *
 * `force-dynamic`: this must never be prerendered or cached. It is a verb.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type JobName = 'screening' | 'retention';

const ALL: JobName[] = ['screening', 'retention'];

export async function POST(request: NextRequest) {
  const secret = process.env.JOBS_SECRET;

  // No secret configured means the endpoint is closed, not open. The safe
  // failure for something that can be called by anybody who knows the URL.
  if (!secret) {
    return NextResponse.json({ error: 'jobs are not configured' }, { status: 503 });
  }

  const provided =
    request.headers.get('x-jobs-secret') ??
    request.headers.get('authorization')?.replace(/^Bearer /i, '') ??
    '';

  if (!timingSafeEqual(provided, secret)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'no database configured' }, { status: 503 });
  }

  const requested = request.nextUrl.searchParams.get('job');
  const jobs: JobName[] =
    requested && (ALL as string[]).includes(requested) ? [requested as JobName] : ALL;

  const results: Record<string, unknown> = {};

  for (const job of jobs) {
    if (job === 'screening') {
      results.screening = await drainScreeningQueue({ limit: 20 });
    }

    if (job === 'retention') {
      // Also scheduled directly with `pg_cron` where that extension exists.
      // Running it twice in a day is harmless — it deletes what is past its
      // window, and the second run finds nothing.
      const admin = createAdminClient();
      const { data, error } = await admin.rpc('purge_expired_data');
      results.retention = error ? { error: error.message } : data;
    }
  }

  return NextResponse.json({ ran: jobs, ...results });
}

/**
 * Constant-time comparison.
 *
 * `===` on a secret leaks its length and, in principle, its prefix through
 * timing. This is a small endpoint behind a shared secret and the attack is
 * not a realistic one — but the correct comparison costs four lines, and
 * writing the incorrect one in a file about background jobs is how it ends up
 * being copied into a file about sessions.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

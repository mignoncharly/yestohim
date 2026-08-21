import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';
import { recordIncident } from '@/lib/observability';
import type { EntityType } from '@/lib/validation/enums';
import { screenAndQueue } from './index';
import type { ScreeningTrigger } from './scope';

/**
 * Draining the screening queue.
 *
 * Until Phase 19 this work happened inside the publish action: two OpenAI
 * round trips between somebody pressing Publish and the page coming back. A
 * slow provider was a slow product, and an unreachable one was a person
 * watching a spinner over a story they had already written.
 *
 * Now a database trigger enqueues, this drains, and the two are connected by
 * nothing except a table. The consequence worth stating plainly: **a provider
 * outage leaves content published and unscreened**, not unpublished. That is
 * the correct direction to fail in for a product where the alternative is
 * refusing to let somebody ask for help because a third party is down.
 *
 * Phase 20 extended what reaches it: community names and descriptions,
 * profile bios and recognitions are public free text and were read by nothing.
 * Conversations are still excluded, and that reasoning is unchanged.
 *
 * It runs in the application rather than in an Edge Function — unlike the
 * email sender — because screening's rules are not trivial. `scope.ts` decides
 * what may be sent to a third party at all, `screen.ts` holds a prompt written
 * specifically for this platform's false positives, and both are unit-tested.
 * Porting them to Deno would mean two copies of the most consequential
 * decision in the pipeline, and the copies would drift.
 */

interface Job {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  trigger: ScreeningTrigger;
  attempts: number;
}

export interface DrainResult {
  claimed: number;
  screened: number;
  failed: number;
  casesOpened: number;
}

const EMPTY: DrainResult = { claimed: 0, screened: 0, failed: 0, casesOpened: 0 };

export async function drainScreeningQueue({
  limit = 20,
}: { limit?: number } = {}): Promise<DrainResult> {
  if (!isSupabaseConfigured()) return EMPTY;

  const admin = createAdminClient();

  // Anything a previous drain claimed and never resolved comes back first.
  await admin.rpc('requeue_stale_screenings');

  const { data, error } = await admin.rpc('claim_screening_batch', { p_limit: limit });
  if (error) {
    await recordIncident('screening', 'provider_error', error.message);
    return EMPTY;
  }

  const jobs = (data ?? []) as Job[];
  const result: DrainResult = { ...EMPTY, claimed: jobs.length };

  for (const job of jobs) {
    try {
      const content = await loadContent(admin, job.entity_type, job.entity_id);

      // The thing is gone — deleted, withdrawn, or made private between the
      // enqueue and now. That is a completed job, not a failed one: there is
      // nothing to screen and nothing anybody needs to look at.
      if (!content) {
        await admin.rpc('mark_screening_result', { p_id: job.id, p_ok: true });
        result.screened += 1;
        continue;
      }

      const verdict = await screenAndQueue(
        { type: job.entity_type, id: job.entity_id },
        content,
        job.trigger,
      );

      if (verdict.caseOpened) result.casesOpened += 1;

      // `unavailable` is a failure of the attempt, not of the job: it goes
      // back to pending and, after five tries, opens a case anyway. "We could
      // not check this" must never be recorded as "this is fine".
      if (!verdict.screened && !verdict.caseOpened) {
        await admin.rpc('mark_screening_result', {
          p_id: job.id,
          p_ok: false,
          p_error: 'provider unavailable',
        });
        result.failed += 1;
      } else {
        await admin.rpc('mark_screening_result', { p_id: job.id, p_ok: true });
        result.screened += 1;
      }
    } catch (cause) {
      await admin.rpc('mark_screening_result', {
        p_id: job.id,
        p_ok: false,
        p_error: cause instanceof Error ? cause.message : String(cause),
      });
      result.failed += 1;
    }
  }

  return result;
}

/**
 * Reads the text of a queued thing, under the service role.
 *
 * The service role is what lets this run with no session at all — a cron job
 * has no `auth.uid()`. What keeps it honest is that the *only* thing read is
 * the title and body of something already in the queue, and the queue is only
 * ever written for content that is public and published, or reported. The
 * scope decision is upstream of this function and is not re-litigated here.
 */
async function loadContent(
  admin: ReturnType<typeof createAdminClient>,
  entityType: EntityType,
  entityId: string,
) {
  if (entityType === 'impact') {
    const { data } = await admin
      .from('impacts')
      .select('title, story, visibility, status, deleted_at')
      .eq('id', entityId)
      .maybeSingle();

    if (!data || data.deleted_at) return null;
    return { title: data.title, body: data.story, visibility: data.visibility, status: data.status };
  }

  if (entityType === 'need') {
    const { data } = await admin
      .from('needs')
      .select('title, description, visibility, status')
      .eq('id', entityId)
      .maybeSingle();

    if (!data) return null;
    return {
      title: data.title,
      body: data.description,
      visibility: data.visibility,
      // `needs` has no draft state; the screening scope wants a content status
      // and 'published' is what "live" means for a request.
      status: 'published' as const,
    };
  }

  if (entityType === 'community') {
    const { data } = await admin
      .from('communities')
      .select('name, description, visibility, status, deleted_at')
      .eq('id', entityId)
      .maybeSingle();

    if (!data || data.deleted_at) return null;
    return {
      title: data.name,
      body: data.description ?? '',
      visibility: data.visibility,
      status: 'published' as const,
    };
  }

  if (entityType === 'profile') {
    const { data } = await admin
      .from('profiles')
      .select('display_name, mission, visibility, status, is_discoverable, deleted_at')
      .eq('id', entityId)
      .maybeSingle();

    if (!data || data.deleted_at || !data.mission) return null;

    // The bio, and not the name. A display name is not content, and a
    // classifier asked to judge one produces exactly the false positives that
    // make a moderation queue unreadable.
    return {
      title: null,
      body: data.mission,
      // A profile that has stopped being discoverable has stopped being a
      // public surface, whatever it was when the job was queued.
      visibility: data.is_discoverable ? data.visibility : 'private',
      status: 'published' as const,
    };
  }

  if (entityType === 'recognition') {
    const { data } = await admin
      .from('recognitions')
      .select('message, visibility, status, consent_state, deleted_at')
      .eq('id', entityId)
      .maybeSingle();

    if (!data || data.deleted_at) return null;

    // Consent withdrawn between the enqueue and now means it is no longer
    // published to anybody, so there is nothing to screen and nothing to send.
    const consented = data.consent_state === 'granted' || data.consent_state === 'not_required';

    return {
      title: null,
      body: data.message,
      visibility: consented ? data.visibility : 'private',
      status: data.status,
    };
  }

  // Offers and everything else reach the queue only through a report, and a
  // report already put a case in front of a person. A private conversation is
  // deliberately never read by a machine — see `scope.ts`.
  return null;
}

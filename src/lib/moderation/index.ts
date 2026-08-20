import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';
import type { EntityType, ReportReason } from '@/lib/validation/enums';
import { screenContent } from './screen';
import type { ScreeningTrigger, ScreenableContent } from './scope';

export { mayScreen, screeningPayload, RISK_CATEGORIES, REVIEW_THRESHOLD } from './scope';
export type { RiskCategory, ScreeningTrigger } from './scope';
export { screenContent } from './screen';
export type { ScreeningVerdict } from './screen';

/**
 * Screening, and what happens to the answer.
 *
 * The only side effect available to this module is **opening a case for a
 * human**. It cannot hide content, restrict an account, or delete anything.
 * That is the roadmap's decision model taken literally — "AI flag → human
 * review" — and it is enforced by what this file is capable of rather than by
 * a rule somebody has to remember.
 *
 * The admin client is used because `moderation_cases` has no client-facing
 * policy at all: a queue readable by the people in it would be worse than no
 * queue. That is also why this module is `server-only` and why nothing here
 * returns the verdict to a caller who could act on it.
 */

/** Which report reason best describes what the machine noticed. */
function reasonFor(signals: Record<string, number>): ReportReason {
  const top = Object.entries(signals).sort(([, a], [, b]) => b - a)[0]?.[0] ?? '';

  if (top.startsWith('sexual/minors') || top === 'exploitation') return 'child_safety';
  if (top === 'scam' || top === 'fake_charity') return 'scam';
  if (top === 'fake_impact') return 'fake_impact';
  if (top.startsWith('hate') || top === 'discrimination') return 'hate_speech';
  if (top.startsWith('harassment')) return 'harassment';
  if (top === 'political_manipulation') return 'spam';
  return 'other';
}

export interface ScreenResult {
  screened: boolean;
  flagged: boolean;
  caseOpened: boolean;
}

/**
 * Screens a piece of content and opens a case if a human should look.
 *
 * Failure is deliberately asymmetric. A provider outage opens a case rather
 * than recording a pass — "we could not check this" and "this is fine" are
 * different facts, and only one of them should let content through unread.
 */
export async function screenAndQueue(
  entity: { type: EntityType; id: string },
  content: ScreenableContent & { title?: string | null; body: string },
  trigger: ScreeningTrigger,
): Promise<ScreenResult> {
  if (!isSupabaseConfigured()) {
    return { screened: false, flagged: false, caseOpened: false };
  }

  const verdict = await screenContent(content, trigger);

  // Out of scope: private, community-only or unpublished content that nobody
  // reported. Nothing was sent anywhere, and nothing is recorded.
  if (!verdict.flagged && !verdict.unavailable && Object.keys(verdict.signals).length === 0) {
    return { screened: true, flagged: false, caseOpened: false };
  }

  if (verdict.unavailable) {
    // Only for content that was actually in scope — an outage must not turn
    // every private draft into a moderation case.
    const { mayScreen } = await import('./scope');
    if (!mayScreen(content, trigger)) {
      return { screened: false, flagged: false, caseOpened: false };
    }

    await openCase(entity, 'other', { unavailable: 1 }, false);
    return { screened: false, flagged: false, caseOpened: true };
  }

  if (!verdict.flagged) {
    // Something registered but stayed under the threshold. Not worth a
    // person's time, and not worth a row either.
    return { screened: true, flagged: false, caseOpened: false };
  }

  await openCase(entity, reasonFor(verdict.signals), verdict.signals, verdict.urgent);
  return { screened: true, flagged: true, caseOpened: true };
}

/**
 * Opens a case, or leaves the existing one alone.
 *
 * Re-screening something already in the queue must not produce a second row —
 * a moderator seeing the same story twice is how a queue stops being read.
 */
async function openCase(
  entity: { type: EntityType; id: string },
  reason: ReportReason,
  signals: Record<string, number>,
  urgent: boolean,
): Promise<void> {
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from('moderation_cases')
    .select('id')
    .eq('entity_type', entity.type)
    .eq('entity_id', entity.id)
    .in('status', ['open', 'reviewing'])
    .maybeSingle();

  if (existing) {
    await admin
      .from('moderation_cases')
      .update({ signals: { ...signals, urgent } })
      .eq('id', existing.id);
    return;
  }

  await admin.from('moderation_cases').insert({
    entity_type: entity.type,
    entity_id: entity.id,
    // Null: nobody reported this. The column is what distinguishes a person's
    // complaint from a machine's suspicion, and a moderator should see which
    // it was before reading anything.
    reported_by: null,
    source: 'automated',
    reason,
    signals: { ...signals, urgent },
  });
}

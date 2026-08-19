import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Application-side audit trail.
 *
 * Most trust-sensitive transitions are recorded by database triggers, which is
 * the safest place for them: they cannot be forgotten by a code path. This
 * helper exists for events that have no single column to watch — a consent
 * withdrawal that spans several rows, an organization verification (Phase 12),
 * a moderation decision (Phase 9).
 *
 * Rules:
 *  - never write user content here; the audit trail must not become a second,
 *    unprotected copy of a private story;
 *  - `context` holds ids, counts and enum values only;
 *  - failures are logged, not thrown: an audit write must never be the reason a
 *    person cannot complete an action.
 */
export interface AuditEvent {
  eventType: string;
  entityType: string;
  entityId?: string | null;
  fromState?: string | null;
  toState?: string | null;
  context?: Record<string, string | number | boolean | null>;
}

export async function recordAuditEvent(
  event: AuditEvent,
  actorId: string | null,
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from('audit_logs').insert({
      event_type: event.eventType,
      actor_id: actorId,
      entity_type: event.entityType,
      entity_id: event.entityId ?? null,
      from_state: event.fromState ?? null,
      to_state: event.toState ?? null,
      context: event.context ?? {},
    });
    if (error) {
      console.error('[audit] failed to record event', event.eventType, error.message);
    }
  } catch (error) {
    console.error(
      '[audit] failed to record event',
      event.eventType,
      error instanceof Error ? error.message : error,
    );
  }
}

import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';

/**
 * Recording that a third party let us down.
 *
 * Every AI path in this product is optional by design: no key means no
 * suggestions from the assistant, and a screening pass that reports
 * `unavailable` — which opens a case for a person rather than recording a
 * clean result. That behaviour is correct and it has one bad property, which
 * Phase 19 exists partly to fix: **a deployment that forgot the key looks
 * exactly like one that chose not to have one.** Both return nothing, quietly,
 * forever.
 *
 * So the absence is written down. Not to `audit_logs` — that table is for
 * trust-sensitive transitions about people, and filling it with provider
 * timeouts would bury the thing it exists to preserve — but to
 * `service_incidents`, which is about services and carries no user id and no
 * content.
 *
 * Recording is best-effort and never throws. An incident log that can fail a
 * publish would be a worse problem than the one it was added to solve.
 */

export type ServiceName = 'openai' | 'email' | 'screening';

export type IncidentKind =
  /** The key is not configured at all. Usually a deployment that forgot. */
  | 'missing_key'
  /** The provider answered with a status we cannot use. */
  | 'provider_error'
  /** The request did not come back in time. */
  | 'timeout'
  /** The answer came back and did not fit the schema we asked for. */
  | 'malformed_response';

export async function recordIncident(
  service: ServiceName,
  kind: IncidentKind,
  detail?: string,
  context: Record<string, string | number | boolean | null> = {},
): Promise<void> {
  if (!isSupabaseConfigured()) return;

  try {
    const admin = createAdminClient();
    await admin.rpc('record_service_incident', {
      p_service: service,
      p_kind: kind,
      // Truncated again here as well as in SQL: a provider's error body can be
      // a page of HTML, and this must not become a place content accumulates.
      p_detail: detail?.slice(0, 500) ?? null,
      p_context: context,
    });
  } catch {
    // Deliberately silent. The caller is already handling a failure; making
    // them handle a second one about the first would be absurd.
  }
}

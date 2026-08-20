import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type { ModerationSubjectRow } from '@/types/database';
import type {
  EntityType,
  ModerationSource,
  ReportReason,
  ReportStatus,
} from '@/lib/validation/enums';

/**
 * The moderation queue.
 *
 * There is no `isStaff()` check in this module and that is deliberate. The
 * policy on `moderation_cases` already returns nothing to anybody who is not
 * staff, so a forgotten guard here produces an empty page rather than a leak.
 * The guard in the page exists to show an honest message, not to keep anyone
 * out.
 */

export interface ModerationCaseSummary {
  id: string;
  entityType: EntityType;
  entityId: string;
  source: ModerationSource;
  reason: ReportReason;
  status: ReportStatus;
  createdAt: string;
  /** Categories the screening returned, if a machine was involved. Never text. */
  flaggedCategories: string[];
}

export async function listOpenCases(): Promise<ModerationCaseSummary[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('moderation_cases')
    .select('id, entity_type, entity_id, source, reason, status, signals, created_at')
    .in('status', ['open', 'reviewing'])
    .order('created_at', { ascending: true })
    .limit(100);

  return (data ?? []).map((row) => ({
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    source: row.source,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at,
    flaggedCategories: readCategories(row.signals),
  }));
}

export async function getCase(caseId: string): Promise<ModerationCaseSummary | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('moderation_cases')
    .select('id, entity_type, entity_id, source, reason, status, signals, created_at')
    .eq('id', caseId)
    .maybeSingle();

  if (!data) return null;
  return {
    id: data.id,
    entityType: data.entity_type,
    entityId: data.entity_id,
    source: data.source,
    reason: data.reason,
    status: data.status,
    createdAt: data.created_at,
    flaggedCategories: readCategories(data.signals),
  };
}

/**
 * The content the case is about.
 *
 * Every call to this writes an audit entry naming the moderator, so it is
 * called once, from the review page, and never from a listing. A queue that
 * previewed the content would log a hundred looks for one decision and make
 * the log worthless.
 */
export async function getCaseSubject(caseId: string): Promise<ModerationSubjectRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('moderation_case_subject', {
    p_case_id: caseId,
  });
  if (error) return null;
  const rows = (data ?? []) as ModerationSubjectRow[];
  return rows[0] ?? null;
}

function readCategories(signals: unknown): string[] {
  if (!signals || typeof signals !== 'object') return [];
  const categories = (signals as Record<string, unknown>).categories;
  if (!Array.isArray(categories)) return [];
  return categories.filter((value): value is string => typeof value === 'string');
}

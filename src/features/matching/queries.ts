import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type { NeedUrgency } from '@/lib/validation/enums';

/**
 * Reading the matcher.
 *
 * There is no ranking logic here, and there should never be: `needs_for_me` is
 * `security invoker`, so the reader's own policies decide what exists before
 * anything is ordered. Reproducing any part of that decision in TypeScript
 * would create a second, weaker copy of it that runs after RLS has already
 * been satisfied — which is the shape most privacy bugs in this codebase would
 * have taken if they had happened.
 */

export const MATCH_REASONS = [
  'language',
  'help_interest',
  'same_city',
  'same_region',
  'remote',
  'experience',
] as const;
export type MatchReason = (typeof MATCH_REASONS)[number];

export interface NeedMatch {
  needId: string;
  title: string;
  description: string;
  urgency: NeedUrgency;
  city: string | null;
  isRemote: boolean;
  createdAt: string;
  /** Facts about the viewer, never about the requester. */
  reasons: MatchReason[];
}

export async function listMatches(limit = 6): Promise<NeedMatch[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('needs_for_me', { p_limit: limit });
  if (error) return [];

  return (data ?? []).map((row) => ({
    needId: row.need_id,
    title: row.title,
    description: row.description,
    urgency: row.urgency,
    city: row.city,
    isRemote: row.is_remote,
    createdAt: row.created_at,
    // Filtered against the known list rather than passed through. A reason
    // string the UI cannot translate would be rendered raw, and a raw string
    // from the matcher is exactly how something about the requester would
    // first appear on screen.
    reasons: (row.reasons ?? []).filter((reason): reason is MatchReason =>
      (MATCH_REASONS as readonly string[]).includes(reason),
    ),
  }));
}

export async function isMatchingEnabled(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('profiles')
    .select('matching_enabled')
    .eq('id', (await supabase.auth.getUser()).data.user?.id ?? '')
    .maybeSingle();
  return data?.matching_enabled ?? true;
}

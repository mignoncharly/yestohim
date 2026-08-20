import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type { TrustSignal } from './components/trust-signals';

/**
 * Trust signals for one person.
 *
 * Comes from a database function, not a column: a stored value would be a
 * score, and a score is one `order by` away from the leaderboard this product
 * refuses. The function runs under the caller's own policies, so the evidence
 * counted is evidence this reader may see — a label built partly from private
 * stories would leak that they exist.
 */
export async function listTrustSignals(profileId: string): Promise<TrustSignal[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('trust_signals', { p_profile_id: profileId });
  if (error || !data) return [];

  return (data as { signal: string; evidence_count: number }[]).map((row) => ({
    signal: row.signal,
    evidenceCount: row.evidence_count,
  }));
}

/**
 * Has the viewer muted this person?
 *
 * Read from the table rather than through `has_muted()`, because the policy on
 * `profile_mutes` already restricts a reader to their own rows — the function
 * would add a `security definer` hop to answer a question the caller is
 * entitled to ask directly.
 */
export async function hasMuted(profileId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data } = await supabase
    .from('profile_mutes')
    .select('muted_id')
    .eq('muter_id', user.id)
    .eq('muted_id', profileId)
    .maybeSingle();

  return Boolean(data);
}

/**
 * People the viewer has muted, for the safety settings screen.
 *
 * Names survive here, unlike in the blocked list: muting changes nothing about
 * what the muter may read, so the profile is still visible to them and the
 * join returns it.
 */
export async function listMuted() {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('profile_mutes')
    .select('muted_id, created_at, person:profiles!profile_mutes_muted_id_fkey(display_name)')
    .order('created_at', { ascending: false });

  return (data ?? []).map((row) => {
    const person = Array.isArray(row.person) ? row.person[0] : row.person;
    return {
      profileId: row.muted_id,
      displayName: person?.display_name ?? null,
      createdAt: row.created_at,
    };
  });
}

/** People the viewer has blocked, for the safety settings screen. */
export async function listBlocked() {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('profile_blocks')
    .select('blocked_id, created_at, person:profiles!profile_blocks_blocked_id_fkey(display_name)')
    .order('created_at', { ascending: false });

  return (data ?? []).map((row) => {
    const person = Array.isArray(row.person) ? row.person[0] : row.person;
    return {
      profileId: row.blocked_id,
      // Null once blocked: the policy hides the profile from the blocker too,
      // which is correct — the id is all that is needed to undo it.
      displayName: person?.display_name ?? null,
      createdAt: row.created_at,
    };
  });
}

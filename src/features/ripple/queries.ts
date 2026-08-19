import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type { ImpactTrustState, ReplicationStatus } from '@/lib/validation/enums';

/**
 * Chain and Ripple reads.
 *
 * Both traversals run under the caller's own policies, so what comes back is
 * the part of the lineage this reader is allowed to see. Two people can
 * therefore get different chains for the same story, and the shorter one is
 * not wrong — a private link ends the branch rather than being counted from a
 * distance. Counting hidden nodes so the totals agreed would announce the
 * existence of private stories by arithmetic.
 */

export interface RippleFigures {
  /** People this action helped directly. */
  directPeople: number;
  /** Distinct people who said it moved them, however many ways they said it. */
  inspiredPeople: number;
  /** Stories that descend from it. */
  replicatedInitiatives: number;
  /** People those stories reached. */
  indirectPeople: number;
  chainDepth: number;
}

export const EMPTY_RIPPLE: RippleFigures = {
  directPeople: 0,
  inspiredPeople: 0,
  replicatedInitiatives: 0,
  indirectPeople: 0,
  chainDepth: 0,
};

export interface ChainNode {
  impactId: string;
  title: string;
  city: string | null;
  authorId: string;
  authorName: string | null;
  trustState: ImpactTrustState;
  depth: number;
  parentId: string | null;
}

export interface MyReplication {
  sourceImpactId: string;
  replicaImpactId: string | null;
  status: ReplicationStatus;
  note: string | null;
}

export async function getRipple(impactId: string): Promise<RippleFigures> {
  if (!isSupabaseConfigured()) return EMPTY_RIPPLE;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('impact_ripple', { p_impact_id: impactId });
  const row = Array.isArray(data) ? data[0] : data;

  if (error || !row) return EMPTY_RIPPLE;

  return {
    directPeople: row.direct_people ?? 0,
    inspiredPeople: row.inspired_people ?? 0,
    replicatedInitiatives: row.replicated_initiatives ?? 0,
    indirectPeople: row.indirect_people ?? 0,
    chainDepth: row.chain_depth ?? 0,
  };
}

/** Everything downstream of a story, as far as this reader may follow it. */
export async function getDescendants(impactId: string): Promise<ChainNode[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase.rpc('impact_descendants', {
    p_impact_id: impactId,
    p_max_depth: 8,
  });

  return hydrate(supabase, (data ?? []) as { impact_id: string; depth: number; parent_id: string }[]);
}

/** Everything a story came from, upwards to the origin. */
export async function getAncestors(impactId: string): Promise<ChainNode[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase.rpc('impact_ancestors', {
    p_impact_id: impactId,
    p_max_depth: 8,
  });

  const rows = ((data ?? []) as { impact_id: string; depth: number }[]).map((row) => ({
    ...row,
    parent_id: '',
  }));

  return (await hydrate(supabase, rows)).sort((a, b) => b.depth - a.depth);
}

/**
 * Turns bare ids into something renderable.
 *
 * A second query rather than an embed: the traversal is a set-returning
 * function, and PostgREST cannot embed through one. Stories the reader cannot
 * see never reach here — the traversal already dropped them.
 */
async function hydrate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: readonly { impact_id: string; depth: number; parent_id: string }[],
): Promise<ChainNode[]> {
  if (rows.length === 0) return [];

  const { data } = await supabase
    .from('impacts')
    .select('id, title, city, author_id, trust_state, author:profiles!impacts_author_id_fkey(display_name)')
    .in('id', rows.map((row) => row.impact_id));

  const byId = new Map((data ?? []).map((row) => [row.id, row]));

  return rows
    .map((row) => {
      const impact = byId.get(row.impact_id);
      if (!impact) return null;
      const author = Array.isArray(impact.author) ? impact.author[0] : impact.author;
      return {
        impactId: impact.id,
        title: impact.title,
        city: impact.city,
        authorId: impact.author_id,
        authorName: author?.display_name ?? null,
        trustState: impact.trust_state,
        depth: row.depth,
        parentId: row.parent_id || null,
      };
    })
    .filter((node): node is ChainNode => node !== null)
    .sort((a, b) => a.depth - b.depth);
}

/** The viewer's own replication declaration for a story, if they made one. */
export async function getMyReplication(
  impactId: string,
  profileId: string | null,
): Promise<MyReplication | null> {
  if (!isSupabaseConfigured() || !profileId) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('impact_replications')
    .select('source_impact_id, replica_impact_id, status, note')
    .eq('source_impact_id', impactId)
    .eq('declared_by', profileId)
    .maybeSingle();

  if (!data) return null;

  return {
    sourceImpactId: data.source_impact_id,
    replicaImpactId: data.replica_impact_id,
    status: data.status,
    note: data.note,
  };
}

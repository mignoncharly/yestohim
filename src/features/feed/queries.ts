import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type {
  EntityType,
  ImpactCategorySlug,
  ImpactTrustState,
  NeedStatus,
  NeedUrgency,
  ReactionType,
} from '@/lib/validation/enums';

/**
 * Feed and Discover reads.
 *
 * All of these go through `activity_feed`, which is a `security_invoker` view:
 * each join inside it runs under the caller's own policies, so content they
 * may not read contributes no row and no fields. There is nothing for this
 * layer to filter, and nothing it could forget to.
 *
 * Ranking is done by the database too — see the relevance expression in the
 * Phase 5 migration. It is deliberately not recomputed here, because a second
 * copy of "what matters" is a second place for a popularity signal to creep
 * in.
 */

export interface FeedItem {
  eventId: number;
  eventType: string;
  entityType: EntityType;
  entityId: string;
  occurredAt: string;
  /** Null for the author of an anonymous Need. */
  actorId: string | null;
  actorName: string | null;
  actorAvatarPath: string | null;
  title: string | null;
  body: string | null;
  categorySlug: ImpactCategorySlug | null;
  city: string | null;
  region: string | null;
  needUrgency: NeedUrgency | null;
  needStatus: NeedStatus | null;
  impactTrustState: ImpactTrustState | null;
  relevance: number;
}

export interface ReactionSummary {
  helped_someone: number;
  inspired_me: number;
  want_to_help: number;
  replicated: number;
}

export const EMPTY_REACTIONS: ReactionSummary = {
  helped_someone: 0,
  inspired_me: 0,
  want_to_help: 0,
  replicated: 0,
};

const FEED_COLUMNS =
  'event_id, event_type, entity_type, entity_id, occurred_at, actor_id, title, body, category_id, community_id, city, region, country_code, need_urgency, need_status, impact_trust_state, recognition_recipient_id, relevance';

type FeedRow = {
  event_id: number;
  event_type: string;
  entity_type: EntityType;
  entity_id: string;
  occurred_at: string;
  actor_id: string | null;
  title: string | null;
  body: string | null;
  category_id: string | null;
  city: string | null;
  region: string | null;
  need_urgency: NeedUrgency | null;
  need_status: NeedStatus | null;
  impact_trust_state: ImpactTrustState | null;
  relevance: number;
};

/**
 * Resolves the incidental lookups a feed row needs for display: category
 * slugs, and the names of actors who are not masked. Two small queries rather
 * than embeds, because `activity_feed` is a view and PostgREST cannot embed
 * through one.
 */
async function decorate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: FeedRow[],
): Promise<FeedItem[]> {
  const categoryIds = [...new Set(rows.map((r) => r.category_id).filter(Boolean))] as string[];
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))] as string[];

  const [categories, actors] = await Promise.all([
    categoryIds.length
      ? supabase.from('impact_categories').select('id, slug').in('id', categoryIds)
      : Promise.resolve({ data: [] }),
    actorIds.length
      ? supabase.from('profiles').select('id, display_name, avatar_path').in('id', actorIds)
      : Promise.resolve({ data: [] }),
  ]);

  const slugById = new Map((categories.data ?? []).map((c) => [c.id, c.slug]));
  const actorById = new Map((actors.data ?? []).map((a) => [a.id, a]));

  return rows.map((row) => {
    const actor = row.actor_id ? actorById.get(row.actor_id) : undefined;
    return {
      eventId: row.event_id,
      eventType: row.event_type,
      entityType: row.entity_type,
      entityId: row.entity_id,
      occurredAt: row.occurred_at,
      actorId: row.actor_id,
      actorName: actor?.display_name ?? null,
      actorAvatarPath: actor?.avatar_path ?? null,
      title: row.title,
      body: row.body,
      categorySlug: (slugById.get(row.category_id ?? '') as ImpactCategorySlug) ?? null,
      city: row.city,
      region: row.region,
      needUrgency: row.need_urgency,
      needStatus: row.need_status,
      impactTrustState: row.impact_trust_state,
      relevance: row.relevance,
    };
  });
}

/**
 * The home feed.
 *
 * Ordered by relevance first and recency second — not by recency alone, which
 * would reward posting often, and not by any measure of attention, which would
 * reward writing for attention.
 */
export async function getFeed({ limit = 30 }: { limit?: number } = {}): Promise<FeedItem[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('activity_feed')
    .select(FEED_COLUMNS)
    .order('relevance', { ascending: false })
    .order('occurred_at', { ascending: false })
    .limit(limit);

  return decorate(supabase, (data ?? []) as FeedRow[]);
}

/** One slice of the feed, for the Discover sections. */
export async function getFeedByEventType(
  eventTypes: readonly string[],
  { limit = 8 }: { limit?: number } = {},
): Promise<FeedItem[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('activity_feed')
    .select(FEED_COLUMNS)
    .in('event_type', eventTypes as string[])
    .order('relevance', { ascending: false })
    .order('occurred_at', { ascending: false })
    .limit(limit);

  return decorate(supabase, (data ?? []) as FeedRow[]);
}

/**
 * Requests near a place.
 *
 * City and region only, because that is all the product stores. The function
 * orders by specificity — same city, then same region, then remote — which is
 * the most this data honestly supports. Nothing here computes a distance.
 */
export async function getNeedsNear(
  city: string | null,
  region: string | null,
  { limit = 10 }: { limit?: number } = {},
) {
  if (!isSupabaseConfigured() || (!city && !region)) return [];

  const supabase = await createClient();
  const { data } = await supabase.rpc('needs_near', {
    p_city: city,
    p_region: region,
    p_limit: limit,
  });

  return data ?? [];
}

/** Per-type tallies for one story. Never summed into a single number. */
export async function getReactionSummary(impactId: string): Promise<ReactionSummary> {
  if (!isSupabaseConfigured()) return EMPTY_REACTIONS;

  const supabase = await createClient();
  const { data } = await supabase
    .from('impact_reaction_summary')
    .select('helped_someone, inspired_me, want_to_help, replicated')
    .eq('impact_id', impactId)
    .maybeSingle();

  return data ?? EMPTY_REACTIONS;
}

/** Which reactions the viewer has already given, so they can be undone. */
export async function getMyReactions(
  impactId: string,
  profileId: string | null,
): Promise<ReactionType[]> {
  if (!isSupabaseConfigured() || !profileId) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('impact_reactions')
    .select('reaction_type')
    .eq('impact_id', impactId)
    .eq('profile_id', profileId);

  return (data ?? []).map((row) => row.reaction_type);
}

/**
 * People whose documented impact is visible — the "people creating impact"
 * section of Discover.
 *
 * Ordered by how recently they documented something, explicitly not by how
 * much: a leaderboard of story counts is the exact shape this product refuses,
 * and sorting by volume would be one.
 */
export async function getActivePeople({ limit = 8 }: { limit?: number } = {}) {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('activity_feed')
    .select('actor_id, occurred_at')
    .eq('event_type', 'impact.created')
    .not('actor_id', 'is', null)
    .order('occurred_at', { ascending: false })
    .limit(60);

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const row of data ?? []) {
    if (row.actor_id && !seen.has(row.actor_id)) {
      seen.add(row.actor_id);
      ordered.push(row.actor_id);
    }
    if (ordered.length >= limit) break;
  }

  if (ordered.length === 0) return [];

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, mission, avatar_path, city')
    .in('id', ordered);

  // Preserves recency order; `in` returns rows in whatever order it likes.
  return ordered
    .map((id) => (profiles ?? []).find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
}

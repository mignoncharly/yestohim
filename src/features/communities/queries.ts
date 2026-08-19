import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type {
  CommunityJoinPolicy,
  CommunityRole,
  CommunityType,
  MembershipState,
  VisibilityLevel,
} from '@/lib/validation/enums';

/**
 * Community reads.
 *
 * The membership policies decide what comes back — a private community returns
 * nothing to a non-member, and its member list returns nothing to anyone
 * outside it. Nothing here filters; it reads.
 */

export interface CommunitySummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  communityType: CommunityType;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  visibility: VisibilityLevel;
  joinPolicy: CommunityJoinPolicy;
  createdBy: string | null;
}

export interface CommunityMemberView {
  profileId: string;
  displayName: string | null;
  avatarPath: string | null;
  mission: string | null;
  role: CommunityRole;
  state: MembershipState;
  joinedAt: string | null;
}

/** Impact-oriented figures. Never used to rank one community against another. */
export interface CommunityImpact {
  actions: number;
  peopleReached: number;
  replicatedInitiatives: number;
  needsResolved: number;
  members: number;
}

export const EMPTY_IMPACT: CommunityImpact = {
  actions: 0,
  peopleReached: 0,
  replicatedInitiatives: 0,
  needsResolved: 0,
  members: 0,
};

const COMMUNITY_COLUMNS =
  'id, slug, name, description, community_type, city, region, country_code, visibility, join_policy, created_by';

type CommunityRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  community_type: CommunityType;
  city: string | null;
  region: string | null;
  country_code: string | null;
  visibility: VisibilityLevel;
  join_policy: CommunityJoinPolicy;
  created_by: string | null;
};

function toSummary(row: CommunityRow): CommunitySummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    communityType: row.community_type,
    city: row.city,
    region: row.region,
    countryCode: row.country_code,
    visibility: row.visibility,
    joinPolicy: row.join_policy,
    createdBy: row.created_by,
  };
}

/**
 * Communities the viewer can see.
 *
 * Ordered by name. Deliberately not by member count or activity: an ordering
 * by size is a league table, and a community that helps four people well is
 * not behind one that helps forty badly.
 */
export async function listCommunities({
  limit = 50,
}: { limit?: number } = {}): Promise<CommunitySummary[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('communities')
    .select(COMMUNITY_COLUMNS)
    .is('deleted_at', null)
    .eq('status', 'active')
    .order('name', { ascending: true })
    .limit(limit);

  return (data ?? []).map((row) => toSummary(row as CommunityRow));
}

export async function getCommunityBySlug(slug: string): Promise<CommunitySummary | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('communities')
    .select(COMMUNITY_COLUMNS)
    .eq('slug', slug)
    .is('deleted_at', null)
    .maybeSingle();

  return data ? toSummary(data as CommunityRow) : null;
}

export async function getCommunityImpact(communityId: string): Promise<CommunityImpact> {
  if (!isSupabaseConfigured()) return EMPTY_IMPACT;

  const supabase = await createClient();
  const { data } = await supabase
    .from('community_impact_summary')
    .select('actions, people_reached, replicated_initiatives, needs_resolved, members')
    .eq('community_id', communityId)
    .maybeSingle();

  if (!data) return EMPTY_IMPACT;

  return {
    actions: data.actions,
    peopleReached: data.people_reached,
    replicatedInitiatives: data.replicated_initiatives,
    needsResolved: data.needs_resolved,
    members: data.members,
  };
}

export async function listCommunityMembers(
  communityId: string,
  { states = ['active'] as MembershipState[] } = {},
): Promise<CommunityMemberView[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('community_members')
    .select('profile_id, role, state, joined_at, person:profiles(display_name, avatar_path, mission)')
    .eq('community_id', communityId)
    .in('state', states)
    .order('joined_at', { ascending: true });

  return (data ?? []).map((row) => {
    const person = Array.isArray(row.person) ? row.person[0] : row.person;
    return {
      profileId: row.profile_id,
      displayName: person?.display_name ?? null,
      avatarPath: person?.avatar_path ?? null,
      mission: person?.mission ?? null,
      role: row.role,
      state: row.state,
      joinedAt: row.joined_at,
    };
  });
}

/** The viewer's own membership, if any. Drives every control on the page. */
export async function getMyMembership(
  communityId: string,
  profileId: string | null,
): Promise<{ role: CommunityRole; state: MembershipState } | null> {
  if (!isSupabaseConfigured() || !profileId) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('community_members')
    .select('role, state')
    .eq('community_id', communityId)
    .eq('profile_id', profileId)
    .maybeSingle();

  return data ?? null;
}

/** Stories and requests belonging to a community, as far as the viewer sees. */
export async function getCommunityContent(communityId: string) {
  if (!isSupabaseConfigured()) return { impacts: [], needs: [] };

  const supabase = await createClient();
  const [impacts, needs] = await Promise.all([
    supabase
      .from('impacts')
      .select('id, title, story, trust_state, published_at')
      .eq('community_id', communityId)
      .eq('status', 'published')
      .is('deleted_at', null)
      .order('published_at', { ascending: false })
      .limit(10),
    supabase
      .from('needs_public')
      .select('id, title, description, status, urgency, is_anonymous, city')
      .eq('community_id', communityId)
      .in('status', ['open', 'in_progress'])
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  return { impacts: impacts.data ?? [], needs: needs.data ?? [] };
}

/**
 * How many nominations are waiting for the signed-in person.
 *
 * Answers only about the caller — it cannot be used to ask whether some other
 * address has been nominated.
 */
export async function countPendingNominations(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('pending_hero_nominations');
  return error ? 0 : (data ?? 0);
}

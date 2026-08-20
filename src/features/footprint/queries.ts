import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import {
  FOOTPRINT_DIMENSIONS,
  YEAR_METRICS,
  type FootprintEntry,
  type YearEntry,
} from './dimensions';

export * from './dimensions';

/**
 * The Footprint, the Year, and the graph.
 *
 * Every function here is a thin read of a SQL function, and that is
 * deliberate: the arithmetic — what counts once, what is reader-scoped, what a
 * stranger may see — is the whole feature, and putting any of it in TypeScript
 * would create a second version of it that runs after RLS is already
 * satisfied. That is the shape almost every leak in this codebase would have
 * had.
 */

export async function getFootprint(profileId: string): Promise<FootprintEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('impact_footprint', {
    p_profile_id: profileId,
  });
  if (error) return [];

  const rows = (data ?? []).filter((row): row is FootprintEntry =>
    (FOOTPRINT_DIMENSIONS as readonly string[]).includes(row.dimension),
  );

  // Sorted into the declared order rather than by value. Ordering five
  // dimensions by size is the first step towards treating the biggest one as
  // the headline, and the headline as a score.
  return FOOTPRINT_DIMENSIONS.map((dimension) =>
    rows.find((row) => row.dimension === dimension),
  ).filter((row): row is FootprintEntry => Boolean(row));
}

export interface PersonRipple {
  directPeople: number;
  inspiredPeople: number;
  replicatedInitiatives: number;
  indirectPeople: number;
  communities: number;
}

export async function getPersonRipple(profileId: string): Promise<PersonRipple | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('person_ripple', { p_profile_id: profileId });
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    directPeople: row.direct_people,
    inspiredPeople: row.inspired_people,
    replicatedInitiatives: row.replicated_initiatives,
    indirectPeople: row.indirect_people,
    communities: row.communities,
  };
}

export async function getYearOfImpact(year: number): Promise<YearEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('year_of_impact', { p_year: year });
  if (error) return [];
  return ordered(data ?? []);
}

/**
 * A shared year, by token, for somebody who may not be signed in.
 *
 * Takes its own client because the page that renders it is reachable signed
 * out, and the function underneath is the one `security definer` in this
 * phase — it returns figures and never a title, an id or a name.
 */
export async function getSharedYear(
  token: string,
  supabase?: SupabaseClient<Database>,
): Promise<YearEntry[]> {
  const client = supabase ?? (await createClient());
  const { data, error } = await client.rpc('shared_year', { p_token: token });
  if (error) return [];
  return ordered(data ?? []);
}

function ordered(rows: { metric: string; value: number; unit: string }[]): YearEntry[] {
  const known = rows.filter((row): row is YearEntry =>
    (YEAR_METRICS as readonly string[]).includes(row.metric),
  );
  return YEAR_METRICS.map((metric) => known.find((row) => row.metric === metric)).filter(
    (row): row is YearEntry => Boolean(row),
  );
}

export interface MeaningfulStory {
  impactId: string;
  title: string;
  happenedOn: string | null;
  peopleCount: number;
  confirmed: boolean;
  recognitions: number;
  replications: number;
  /** Whether anything about it may appear outside the product. */
  isShareable: boolean;
}

export async function getMeaningfulStories(
  year: number,
  limit = 3,
): Promise<MeaningfulStory[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('meaningful_stories', {
    p_year: year,
    p_limit: limit,
  });
  if (error) return [];
  return (data ?? []).map((row) => ({
    impactId: row.impact_id,
    title: row.title,
    happenedOn: row.happened_on,
    peopleCount: row.people_count,
    confirmed: row.confirmed,
    recognitions: row.recognitions,
    replications: row.replications,
    isShareable: row.is_shareable,
  }));
}

export interface YearShare {
  year: number;
  token: string;
  revokedAt: string | null;
}

export async function getYearShare(year: number): Promise<YearShare | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('year_shares')
    .select('year, token, revoked_at')
    .eq('year', year)
    .maybeSingle();
  if (!data) return null;
  return { year: data.year, token: data.token, revokedAt: data.revoked_at };
}

export interface GraphNode {
  impactId: string;
  parentImpactId: string | null;
  title: string;
  city: string | null;
  depth: number;
  peopleCount: number;
  isRoot: boolean;
}

export async function getImpactGraph(impactId: string, depth = 4): Promise<GraphNode[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('impact_graph', {
    p_impact_id: impactId,
    p_depth: depth,
  });
  if (error) return [];
  return (data ?? []).map((row) => ({
    impactId: row.impact_id,
    parentImpactId: row.parent_impact_id,
    title: row.title,
    city: row.city,
    depth: row.depth,
    peopleCount: row.people_count,
    isRoot: row.is_root,
  }));
}

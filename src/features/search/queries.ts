import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type { EntityType, Locale } from '@/lib/validation/enums';

/**
 * Search.
 *
 * There was none until Phase 18 — no index, no column, no entry point — while
 * Phase 10's launchable set named "Search / Discover". Past the first thirty
 * items nothing was findable at all.
 *
 * Everything that makes it safe lives in `search_everything()`, which is
 * `security invoker`: each branch joins its source table under the reader's
 * own policies, so a row they may not read produces nothing — not a title, not
 * a snippet, not the knowledge that it matched. That last part is the reason
 * this could not be a query written here. A search index is the one surface
 * where "we found something but will not show it" is itself a disclosure, and
 * the only reliable defence is that the row never reaches the process.
 */

export interface SearchHit {
  kind: EntityType;
  id: string;
  /** Communities are addressed by slug; everything else by id. */
  slug: string | null;
  title: string;
  snippet: string | null;
  city: string | null;
}

/** Where a hit takes the reader. */
export function hrefFor(hit: SearchHit): string {
  switch (hit.kind) {
    case 'impact':
      return `/impact/${hit.id}`;
    case 'need':
      return `/needs/${hit.id}`;
    case 'community':
      return hit.slug ? `/communities/${hit.slug}` : '/communities';
    default:
      return '/';
  }
}

export async function search(
  query: string,
  locale: Locale,
  { limit = 20 }: { limit?: number } = {},
): Promise<SearchHit[]> {
  const trimmed = query.trim();

  // Below two characters there is nothing to match on and every query is a
  // full scan of three GIN indexes for a result nobody wanted.
  if (!isSupabaseConfigured() || trimmed.length < 2) return [];

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('search_everything', {
    p_query: trimmed,
    p_locale: locale,
    p_limit: limit,
  });

  if (error || !data) return [];

  return data.map((row) => ({
    kind: row.kind,
    id: row.id,
    slug: row.slug,
    title: row.title,
    snippet: row.snippet,
    city: row.city,
  }));
}

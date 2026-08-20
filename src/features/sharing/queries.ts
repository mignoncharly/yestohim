import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type { ImpactSummary } from '@/features/impact/queries';
import type { ImpactCategorySlug } from '@/lib/validation/enums';

/**
 * Reads for the public surfaces.
 *
 * Every query here filters to published and public explicitly, on top of the
 * policies that would already do it. The redundancy is deliberate: these
 * results end up in a sitemap, in an Open Graph tag and in structured data —
 * places where a mistake is cached by services this product does not control
 * and cannot ask to forget.
 */

const PUBLIC_COLUMNS =
  'id, author_id, title, story, community_id, happened_on, city, region, country_code, visibility, trust_state, confirmation_requested, status, published_at, created_at, category:impact_categories!impacts_category_id_fkey(slug), secondary:impact_categories!impacts_secondary_category_id_fkey(slug), author:profiles!impacts_author_id_fkey(display_name, avatar_path)';

type EmbeddedRecord<T> = T | T[] | null;

function one<T>(value: EmbeddedRecord<T>): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** Published, public stories that name a given city. */
export async function listPublicImpactsInCity(
  city: string,
  { limit = 50 }: { limit?: number } = {},
): Promise<ImpactSummary[]> {
  if (!isSupabaseConfigured() || !city.trim()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('impacts')
    .select(PUBLIC_COLUMNS)
    .eq('status', 'published')
    .eq('visibility', 'public')
    .is('deleted_at', null)
    .ilike('city', city.trim())
    .order('published_at', { ascending: false })
    .limit(limit);

  return (data ?? []).map((row) => {
    const author = one<{ display_name: string | null; avatar_path: string | null }>(row.author);
    return {
      id: row.id,
      authorId: row.author_id,
      authorName: author?.display_name ?? null,
      authorAvatarPath: author?.avatar_path ?? null,
      title: row.title,
      story: row.story,
      categorySlug: (one(row.category)?.slug as ImpactCategorySlug | undefined) ?? null,
      secondaryCategorySlug:
        (one(row.secondary)?.slug as ImpactCategorySlug | undefined) ?? null,
      communityId: row.community_id,
      happenedOn: row.happened_on,
      city: row.city,
      region: row.region,
      countryCode: row.country_code,
      visibility: row.visibility,
      trustState: row.trust_state,
      confirmationRequested: row.confirmation_requested,
      status: row.status,
      publishedAt: row.published_at,
      createdAt: row.created_at,
    };
  });
}

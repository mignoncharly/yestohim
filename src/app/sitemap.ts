import type { MetadataRoute } from 'next';
import { absoluteUrl, isSupabaseConfigured, publicEnv } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { routing } from '@/lib/i18n/routing';

export const revalidate = 3600;

/**
 * The sitemap.
 *
 * Built from the same rule as everything else public: a story appears only if
 * it is published and public, and a community only if it is public. The query
 * runs through the ordinary anon-key client, so Row Level Security decides —
 * this file cannot list something it is not allowed to read, whatever it asks
 * for.
 *
 * Requests for help are deliberately absent. So are profiles: a page about a
 * person, listed for crawling, is a decision that belongs to the person and
 * not to a sitemap generator.
 *
 * Every entry carries its three language alternates, because `localePrefix` is
 * `always` and each language is a real, separate, canonical URL.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (publicEnv.NEXT_PUBLIC_APP_ENV !== 'production') return [];

  const staticPaths = ['', '/discover', '/communities', '/terms', '/privacy', '/impressum'];
  const entries: MetadataRoute.Sitemap = staticPaths.map((path) => localised(path, 0.5));

  if (!isSupabaseConfigured()) return entries;

  const supabase = await createClient();

  const [impacts, communities] = await Promise.all([
    supabase
      .from('impacts')
      .select('id, published_at, city')
      .eq('status', 'published')
      .eq('visibility', 'public')
      .is('deleted_at', null)
      .order('published_at', { ascending: false })
      .limit(5_000),
    supabase
      .from('communities')
      .select('slug, updated_at')
      .eq('visibility', 'public')
      .eq('status', 'active')
      .is('deleted_at', null)
      .limit(2_000),
  ]);

  for (const impact of impacts.data ?? []) {
    entries.push(
      localised(`/impact/${impact.id}`, 0.8, impact.published_at ?? undefined),
    );
  }

  for (const community of communities.data ?? []) {
    entries.push(
      localised(`/communities/${community.slug}`, 0.6, community.updated_at ?? undefined),
    );
  }

  // Cities are derived from public stories rather than stored, so the list
  // cannot contain a place that only appears in something private.
  const cities = new Set(
    (impacts.data ?? [])
      .map((impact) => impact.city?.trim())
      .filter((city): city is string => Boolean(city)),
  );

  for (const city of cities) {
    entries.push(localised(`/cities/${encodeURIComponent(city.toLowerCase())}`, 0.4));
  }

  return entries;
}

function localised(
  path: string,
  priority: number,
  lastModified?: string,
): MetadataRoute.Sitemap[number] {
  return {
    url: absoluteUrl(`/${routing.defaultLocale}${path}`),
    lastModified: lastModified ? new Date(lastModified) : undefined,
    changeFrequency: 'weekly',
    priority,
    alternates: {
      languages: Object.fromEntries(
        routing.locales.map((locale) => [locale, absoluteUrl(`/${locale}${path}`)]),
      ),
    },
  };
}

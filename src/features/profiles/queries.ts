import 'server-only';

import { cache } from 'react';
import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import type {
  ContributionMode,
  EntityStatus,
  ImpactCategorySlug,
  Locale,
  VisibilityLevel,
} from '@/lib/validation/enums';

/**
 * Profile reads.
 *
 * Every query here runs under the caller's own session, so Row Level Security
 * decides what comes back. A profile the viewer may not see returns null from
 * the database, not from a check written here — which is the only arrangement
 * where forgetting a check is harmless.
 */

export interface ProfileTaxonomies {
  interests: ImpactCategorySlug[];
  helpInterests: ImpactCategorySlug[];
  contributionModes: ContributionMode[];
  languages: string[];
}

export interface ProfileDetail extends ProfileTaxonomies {
  id: string;
  displayName: string | null;
  mission: string | null;
  avatarPath: string | null;
  city: string | null;
  region: string | null;
  countryCode: string | null;
  preferredLocale: Locale;
  visibility: VisibilityLevel;
  status: EntityStatus;
  isDiscoverable: boolean;
  onboardingCompletedAt: string | null;
  /**
   * When this person attested to meeting the minimum age, or null.
   *
   * Selected because a screen has to be able to tell somebody whether they
   * have done it. It was missing for three phases, and the settings page read
   * it through an `as unknown as` cast that made a permanent "not confirmed"
   * look like a working feature to `tsc`.
   */
  ageConfirmedAt: string | null;
}

export const EMPTY_TAXONOMIES: ProfileTaxonomies = {
  interests: [],
  helpInterests: [],
  contributionModes: [],
  languages: [],
};

/** The impact-area taxonomy, ordered as the product wants it presented. */
export const listImpactCategories = cache(async (): Promise<ImpactCategorySlug[]> => {
  if (!isSupabaseConfigured()) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from('impact_categories')
    .select('slug')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  return (data ?? []).map((row) => row.slug as ImpactCategorySlug);
});

export async function getProfileTaxonomies(profileId: string): Promise<ProfileTaxonomies> {
  if (!isSupabaseConfigured()) return EMPTY_TAXONOMIES;

  const supabase = await createClient();

  // Four small reads in parallel rather than one join: the taxonomy tables are
  // independent, each returns a handful of rows, and a join would have to be
  // unpicked into four arrays anyway.
  const [interests, helpInterests, modes, languages] = await Promise.all([
    supabase.from('profile_interests').select('impact_categories(slug)').eq('profile_id', profileId),
    supabase
      .from('profile_help_interests')
      .select('impact_categories(slug)')
      .eq('profile_id', profileId),
    supabase.from('profile_contribution_modes').select('mode').eq('profile_id', profileId),
    supabase.from('profile_languages').select('language_code').eq('profile_id', profileId),
  ]);

  return {
    interests: slugsFrom(interests.data),
    helpInterests: slugsFrom(helpInterests.data),
    contributionModes: (modes.data ?? []).map((row) => row.mode),
    languages: (languages.data ?? []).map((row) => row.language_code),
  };
}

/** Unwraps the embedded `impact_categories(slug)` shape from PostgREST. */
function slugsFrom(rows: unknown): ImpactCategorySlug[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => {
      const embedded = (row as { impact_categories?: { slug?: string } | { slug?: string }[] })
        .impact_categories;
      const record = Array.isArray(embedded) ? embedded[0] : embedded;
      return record?.slug;
    })
    .filter((slug): slug is ImpactCategorySlug => typeof slug === 'string');
}

/**
 * A full profile by id, or null when the viewer may not see it.
 *
 * "May not see it" and "does not exist" deliberately produce the same result:
 * a 404 for a profile that is private tells the asker it exists, which is the
 * kind of small leak that matters when the person is hiding for a reason.
 */
export async function getProfileDetail(profileId: string): Promise<ProfileDetail | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from('profiles')
    .select(
      'id, display_name, mission, avatar_path, city, region, country_code, preferred_locale, visibility, status, is_discoverable, onboarding_completed_at, age_confirmed_at',
    )
    .eq('id', profileId)
    .maybeSingle();

  if (!data) return null;

  const taxonomies = await getProfileTaxonomies(data.id);

  return {
    id: data.id,
    displayName: data.display_name,
    mission: data.mission,
    avatarPath: data.avatar_path,
    city: data.city,
    region: data.region,
    countryCode: data.country_code,
    preferredLocale: data.preferred_locale,
    visibility: data.visibility,
    status: data.status,
    isDiscoverable: data.is_discoverable,
    onboardingCompletedAt: data.onboarding_completed_at,
    ageConfirmedAt: data.age_confirmed_at,
    ...taxonomies,
  };
}

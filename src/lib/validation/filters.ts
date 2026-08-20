import { z } from 'zod';

import {
  IMPACT_CATEGORY_SLUGS,
  NEED_URGENCIES,
  type ImpactCategorySlug,
  type NeedUrgency,
} from './enums';

/**
 * Filters that arrive in a URL.
 *
 * The Need form has collected category, place, language, urgency and remote
 * since Phase 4, and the list offered no way to filter by any of them. This is
 * the other half.
 *
 * They are URL parameters rather than component state on purpose. A filtered
 * list is a thing people send to each other — "here are the requests near you
 * that need German" is a link, and a link that loses its filters on the way is
 * not one. It also means the whole page stays a Server Component: no
 * client-side store, no hydration, no second copy of the query.
 *
 * Everything is parsed rather than trusted. A query string is user input that
 * happens to look like configuration, and `catch()` means a hand-edited URL
 * degrades to the unfiltered list instead of erroring — which is the right
 * outcome for something people paste around.
 */

/** Trimmed, bounded free text, or undefined. Never an empty string. */
const place = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .optional()
  .catch(undefined);

export const needFiltersSchema = z.object({
  category: z.enum(IMPACT_CATEGORY_SLUGS).optional().catch(undefined),
  city: place,
  region: place,
  /** ISO 639-1, matching `profile_languages` and `needs.language_codes`. */
  language: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2}$/)
    .optional()
    .catch(undefined),
  urgency: z.enum(NEED_URGENCIES).optional().catch(undefined),
  /** Tri-state: on, off, or "do not care" — which is not the same as off. */
  remote: z
    .enum(['yes', 'no'])
    .optional()
    .catch(undefined),
  cursor: z.string().max(512).optional().catch(undefined),
});

export type NeedFilters = z.infer<typeof needFiltersSchema>;

export interface ResolvedNeedFilters {
  category?: ImpactCategorySlug;
  city?: string;
  region?: string;
  language?: string;
  urgency?: NeedUrgency;
  remote?: boolean;
  cursor?: string;
}

/**
 * Reads filters out of `searchParams`.
 *
 * Repeated parameters collapse to the first: `?urgency=soon&urgency=urgent` is
 * somebody's URL being mangled, not a request for two urgencies, and picking
 * one is friendlier than refusing the page.
 */
export function readNeedFilters(
  params: Record<string, string | string[] | undefined>,
): ResolvedNeedFilters {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;

  const parsed = needFiltersSchema.parse({
    category: first(params.category),
    city: first(params.city),
    region: first(params.region),
    language: first(params.language),
    urgency: first(params.urgency),
    remote: first(params.remote),
    cursor: first(params.cursor),
  });

  return {
    category: parsed.category,
    city: parsed.city,
    region: parsed.region,
    language: parsed.language,
    urgency: parsed.urgency,
    remote: parsed.remote === undefined ? undefined : parsed.remote === 'yes',
    cursor: parsed.cursor,
  };
}

/** True when anything is actually narrowing the list. */
export function hasActiveFilters(filters: ResolvedNeedFilters): boolean {
  return Boolean(
    filters.category ||
      filters.city ||
      filters.region ||
      filters.language ||
      filters.urgency ||
      filters.remote !== undefined,
  );
}

/**
 * Rebuilds the query string, dropping the cursor.
 *
 * Changing a filter has to restart the list: a cursor is a position in one
 * ordering, and carrying it into a different one lands the reader in the
 * middle of results they have never seen the beginning of.
 */
export function filterQuery(
  filters: ResolvedNeedFilters,
  overrides: Partial<Record<keyof ResolvedNeedFilters, string | undefined>> = {},
): string {
  const params = new URLSearchParams();

  const values: Record<string, string | undefined> = {
    category: filters.category,
    city: filters.city,
    region: filters.region,
    language: filters.language,
    urgency: filters.urgency,
    remote: filters.remote === undefined ? undefined : filters.remote ? 'yes' : 'no',
    ...overrides,
  };

  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }

  const query = params.toString();
  return query ? `?${query}` : '';
}

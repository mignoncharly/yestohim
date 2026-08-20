/**
 * What the Footprint and the Year are made of.
 *
 * Kept free of `server-only` so the lists can be tested without a database, a
 * request or a running server — the same split as `features/auth/gate.ts` and
 * `lib/ai/scope.ts`. The module that *reads* the figures needs the server;
 * deciding which figures exist does not.
 *
 * These lists are also the contract with SQL: `impact_footprint()` and
 * `year_of_impact()` emit exactly these names, and a unit test fails if the
 * two drift apart.
 */

/** The five dimensions, in the order they are shown — never by size. */
export const FOOTPRINT_DIMENSIONS = [
  'direct_impact',
  'community_contribution',
  'replication',
  'consistency',
  'recognition',
] as const;
export type FootprintDimension = (typeof FOOTPRINT_DIMENSIONS)[number];

export interface FootprintEntry {
  dimension: FootprintDimension;
  value: number;
  /**
   * people | communities | initiatives | months.
   *
   * Carried all the way to the UI on purpose. Five figures in five units read
   * as five different quantities; five bare numbers read as a scoreboard.
   */
  unit: string;
}

export const YEAR_METRICS = [
  'people_directly_helped',
  'people_who_recognized_you',
  'initiatives_inspired',
  'people_reached_indirectly',
  'communities_involved',
  'stories_documented',
] as const;
export type YearMetric = (typeof YEAR_METRICS)[number];

export interface YearEntry {
  metric: YearMetric;
  value: number;
  unit: string;
}

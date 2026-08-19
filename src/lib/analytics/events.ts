/**
 * Product analytics event registry.
 *
 * What is measured shapes what gets built, so the registry is closed on
 * purpose. Every event below describes something that actually happened
 * between people. There is deliberately no `post_viewed`, `profile_viewed`,
 * `session_length` or `feed_scrolled`: measuring attention is the first step
 * towards optimizing for it.
 *
 * North Star: resolved Needs. Broader: meaningful impact actions.
 */

export const ANALYTICS_EVENTS = {
  signup_completed: 'signup_completed',
  onboarding_completed: 'onboarding_completed',
  impact_created: 'impact_created',
  impact_confirmed: 'impact_confirmed',
  need_created: 'need_created',
  help_offered: 'help_offered',
  help_accepted: 'help_accepted',
  need_resolved: 'need_resolved',
  recognition_created: 'recognition_created',
  recognition_consented: 'recognition_consented',
  impact_replicated: 'impact_replicated',
  community_created: 'community_created',
  community_joined: 'community_joined',
} as const;

export type AnalyticsEvent = keyof typeof ANALYTICS_EVENTS;

/**
 * Event properties.
 *
 * Ids and coarse, non-identifying dimensions only. Never story text, never a
 * beneficiary, never the author of an anonymous Need, never a precise
 * location. If a property would let someone reconstruct who was helped, it does
 * not belong in analytics.
 */
export interface AnalyticsProperties {
  /** Category slug, e.g. 'integration'. Taxonomy value, not free text. */
  categorySlug?: string;
  /** Coarse location, country level at most. */
  countryCode?: string;
  /** Whether the actor was acting inside a community context. */
  inCommunity?: boolean;
  /** Visibility chosen by the author, to see whether privacy defaults work. */
  visibility?: string;
  /** Locale in use, to verify the DE/FR/EN split. */
  locale?: string;
}

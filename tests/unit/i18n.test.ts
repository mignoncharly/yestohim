import { describe, expect, it } from 'vitest';
import de from '@/locales/de.json';
import en from '@/locales/en.json';
import fr from '@/locales/fr.json';
import {
  BENEFICIARY_DISCLOSURE,
  BENEFICIARY_TYPES,
  COMMUNITY_ROLES,
  COMMUNITY_TYPES,
  CONSENT_STATES,
  CONTENT_STATUSES,
  CONTRIBUTION_MODES,
  HELP_OFFER_STATUSES,
  IMPACT_CATEGORY_SLUGS,
  IMPACT_TRUST_STATES,
  COMMUNITY_VISIBILITY_LEVELS,
  CONNECTION_STATUSES,
  EMAIL_FREQUENCIES,
  LOCALES,
  MODERATION_SOURCES,
  NEED_AUDIENCES,
  NEED_STATUSES,
  NEED_URGENCIES,
  REACTION_TYPES,
  RECOGNITION_QUALITIES,
  REPORT_REASONS,
  REPORT_STATUSES,
  VISIBILITY_LEVELS,
  taxonomyKey,
  type TaxonomyNamespace,
} from '@/lib/validation/enums';
import {
  NOTIFICATION_TYPES,
  OFFERED_CHANNELS,
} from '@/lib/validation/notification';

/**
 * The i18n contract, enforced.
 *
 * Two failures this catches, both of which are otherwise invisible until a
 * user hits the screen:
 *
 *  1. A key added to one language and forgotten in the others. In development
 *     `request.ts` throws on a missing key, so a half-translated screen is a
 *     crash for whoever is working in that language — usually not the person
 *     who added the key.
 *  2. A taxonomy value added to `enums.ts` (and to a migration) without the
 *     three labels that make it renderable. The product rule is that no
 *     business vocabulary is ever written in one language; this is where that
 *     rule is actually checked.
 */

type Messages = Record<string, unknown>;

const CATALOGUES: Record<(typeof LOCALES)[number], Messages> = { de, fr, en };

/** Flattens to dotted keys so two catalogues can be compared as flat sets. */
function flatten(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [prefix];
  }
  return Object.entries(value as Messages).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

function resolve(messages: Messages, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, segment) =>
        node && typeof node === 'object'
          ? (node as Messages)[segment]
          : undefined,
      messages,
    );
}

/**
 * Every closed set in the product vocabulary, paired with the namespace it
 * renders through. The `Record<TaxonomyNamespace, …>` type is the point:
 * adding a namespace to `TAXONOMY_NAMESPACES` without listing its values here
 * fails to compile, so a new taxonomy cannot slip past this test.
 */
const TAXONOMY_VALUES: Record<TaxonomyNamespace, readonly string[]> = {
  visibility: VISIBILITY_LEVELS,
  beneficiaryDisclosure: BENEFICIARY_DISCLOSURE,
  beneficiaryType: BENEFICIARY_TYPES,
  impactTrustState: IMPACT_TRUST_STATES,
  needStatus: NEED_STATUSES,
  helpOfferStatus: HELP_OFFER_STATUSES,
  needUrgency: NEED_URGENCIES,
  needAudience: NEED_AUDIENCES,
  reactionType: REACTION_TYPES,
  recognitionQuality: RECOGNITION_QUALITIES,
  consentState: CONSENT_STATES,
  communityType: COMMUNITY_TYPES,
  communityRole: COMMUNITY_ROLES,
  contributionMode: CONTRIBUTION_MODES,
  reportReason: REPORT_REASONS,
  impactCategory: IMPACT_CATEGORY_SLUGS,
  moderationSource: MODERATION_SOURCES,
  emailFrequency: EMAIL_FREQUENCIES,
  connectionStatus: CONNECTION_STATUSES,
};

/** True when every string reachable inside a value is non-empty. */
function isFilled(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0 && value.every(isFilled);
  if (value && typeof value === 'object') {
    const entries = Object.values(value as Record<string, unknown>);
    return entries.length > 0 && entries.every(isFilled);
  }
  return false;
}

describe('message catalogues', () => {
  it('exist for every supported locale', () => {
    expect(Object.keys(CATALOGUES).sort()).toEqual([...LOCALES].sort());
  });

  it.each(LOCALES.filter((locale) => locale !== 'de'))(
    'declares exactly the same keys in %s as in de',
    (locale) => {
      const reference = flatten(CATALOGUES.de).sort();
      const candidate = flatten(CATALOGUES[locale]).sort();

      expect(candidate.filter((key) => !reference.includes(key))).toEqual([]);
      expect(reference.filter((key) => !candidate.includes(key))).toEqual([]);
    },
  );

  it.each(LOCALES)('has no blank or placeholder values in %s', (locale) => {
    const blank = flatten(CATALOGUES[locale]).filter((key) => {
      const value = resolve(CATALOGUES[locale], key);

      /*
       * Most values are strings. The legal documents are arrays of sections,
       * each with a title and a list of paragraphs, because a privacy notice
       * is prose rather than labels and numbering its paragraphs as keys would
       * make it unreadable to whoever has to edit it.
       *
       * `flatten` treats an array as a leaf, so the key-parity check above
       * still catches a section list missing from French. This is the other
       * half: every string inside one has to be non-empty.
       */
      if (Array.isArray(value)) return !isFilled(value);

      // One deliberate empty string: `connections.hintByStatus.none` is the
      // state in which the control renders nothing at all, so there is no
      // sentence to write. Listing it here rather than inventing copy for a
      // screen nobody sees.
      if (key === 'connections.hintByStatus.none') return false;

      return typeof value !== 'string' || value.trim().length === 0;
    });

    expect(blank).toEqual([]);
  });
});

describe('product taxonomy', () => {
  const cases = Object.entries(TAXONOMY_VALUES).flatMap(([namespace, values]) =>
    values.map((value) => taxonomyKey(namespace as TaxonomyNamespace, value)),
  );

  it.each(LOCALES)('translates every enum value in %s', (locale) => {
    const missing = cases.filter((key) => typeof resolve(CATALOGUES[locale], key) !== 'string');
    expect(missing).toEqual([]);
  });

  it('has no orphaned taxonomy labels left behind by a removed enum value', () => {
    const declared = new Set(cases);
    const present = flatten(CATALOGUES.de).filter((key) => key.startsWith('taxonomy.'));

    expect(present.filter((key) => !declared.has(key))).toEqual([]);
  });
});

/**
 * Keys the code builds at runtime, and the values they can be built from.
 *
 * `TAXONOMY_VALUES` above covers the closed sets that render through
 * `taxonomyKey()`. It does not cover the larger family: every
 * `t(`something.${value}`)` in a component. Those are the keys that break in
 * exactly the way `staff.source.automated` broke — silently, in one language,
 * on a screen nobody opens during development.
 *
 * Each entry is a key prefix and the values that reach it. Where a component
 * iterates a constant, the constant is used, so adding a value to the
 * vocabulary fails here until it is translated. Where the values come out of
 * the database, they are listed with the function that produces them: that
 * list cannot catch a value added to SQL and nowhere else, but the orphan
 * check below catches the reverse, and a wrong list shows up the first time
 * somebody edits either side.
 */
const DYNAMIC_KEYS: { prefix: string; values: readonly string[]; source: string }[] = [
  // Components iterating a TypeScript constant.
  { prefix: 'community.roles', values: COMMUNITY_ROLES, source: 'communities/[slug]/page.tsx' },
  {
    // Only two, since Phase 21. A community's audience is its membership;
    // "my connections" is not a coherent audience for a group that outlives
    // whoever created it, and a check constraint enforces that.
    prefix: 'community.create.visibilityExplainer',
    values: COMMUNITY_VISIBILITY_LEVELS,
    source: 'community-form.tsx',
  },
  { prefix: 'connections.action', values: CONNECTION_STATUSES, source: 'connection-control.tsx' },
  {
    prefix: 'connections.hintByStatus',
    values: CONNECTION_STATUSES,
    source: 'connection-control.tsx',
  },
  { prefix: 'connections.status', values: CONNECTION_STATUSES, source: 'taxonomy' },
  {
    prefix: 'impact.visibilityExplainer',
    values: VISIBILITY_LEVELS,
    source: 'impact-form.tsx',
  },
  { prefix: 'need.visibilityExplainer', values: VISIBILITY_LEVELS, source: 'need-form.tsx' },
  { prefix: 'impact.status', values: CONTENT_STATUSES, source: 'impact-card.tsx, impact-view.tsx' },
  { prefix: 'need.urgency', values: NEED_URGENCIES, source: 'needs/[id]/page.tsx' },
  { prefix: 'staff.status', values: REPORT_STATUSES, source: 'staff/page.tsx' },
  { prefix: 'staff.source', values: MODERATION_SOURCES, source: 'staff/page.tsx' },
  { prefix: 'locale.names', values: LOCALES, source: 'locale-switcher.tsx' },
  {
    // The offer transitions a person can actually be shown. `offered` is the
    // state an offer starts in, so it is never a button.
    prefix: 'need.offer.actions',
    values: HELP_OFFER_STATUSES.filter((status) => status !== 'offered'),
    source: 'offer-panel.tsx',
  },
  {
    // Built in SQL as `'recognized_for_' || quality`, so the value set is the
    // recognition vocabulary and drifts with it.
    prefix: 'safety.trust.signals',
    values: [
      ...RECOGNITION_QUALITIES.map((quality) => `recognized_for_${quality}`),
      'often_helps',
      'work_replicated',
      'community_builder',
    ],
    source: 'trust_signals()',
  },
  {
    prefix: 'notifications.types',
    values: NOTIFICATION_TYPES.map((type) => type.replace('.', '_')),
    source: 'notifications/page.tsx, preferences-form.tsx',
  },
  {
    prefix: 'notifications.typeHints',
    values: NOTIFICATION_TYPES.map((type) => type.replace('.', '_')),
    source: 'preferences-form.tsx',
  },
  {
    prefix: 'notifications.channels',
    values: OFFERED_CHANNELS,
    source: 'preferences-form.tsx',
  },

  // Values that come out of the database. The named function is the authority;
  // this list is a mirror of it, guarded in both directions.
  {
    prefix: 'feed.events',
    values: [
      'impact_created',
      'need_created',
      'need_resolved',
      'recognition_created',
      'impact_replicated',
    ],
    source: 'activity_events.event_type',
  },
  {
    prefix: 'footprint.dimensions',
    values: [
      'direct_impact',
      'community_contribution',
      'replication',
      'consistency',
      'recognition',
    ],
    source: 'impact_footprint()',
  },
  {
    prefix: 'footprint.units',
    values: ['people', 'communities', 'initiatives', 'months', 'stories'],
    source: 'impact_footprint()',
  },
  {
    prefix: 'year.metrics',
    values: [
      'people_directly_helped',
      'people_who_recognized_you',
      'initiatives_inspired',
      'people_reached_indirectly',
      'communities_involved',
      'stories_documented',
    ],
    source: 'year_of_impact()',
  },
  {
    prefix: 'matching.reasons',
    values: ['language', 'help_interest', 'same_city', 'same_region', 'remote', 'experience'],
    source: 'recommended_needs()',
  },
  {
    prefix: 'metrics.stages',
    values: [
      'needs_receiving_help',
      'helped_needs_resolved',
      'stories_replicated',
      'helpers_who_returned',
      'matched_offers_accepted',
    ],
    source: 'loop_metrics()',
  },
];

describe('keys built at runtime', () => {
  const cases = DYNAMIC_KEYS.flatMap(({ prefix, values, source }) =>
    values.map((value) => [`${prefix}.${value}`, source] as const),
  );

  it.each(LOCALES)('every runtime-built key resolves in %s', (locale) => {
    const missing = cases
      .filter(([key]) => typeof resolve(CATALOGUES[locale], key) !== 'string')
      .map(([key, source]) => `${key} (built in ${source})`);

    expect(missing).toEqual([]);
  });

  /**
   * The other direction, and the one that keeps the lists above honest.
   *
   * A key sitting under one of these prefixes that nothing can build is either
   * copy for a value that no longer exists, or a value this table has not been
   * told about. Both are worth a moment of somebody's attention.
   */
  it('has no key under those prefixes that nothing can build', () => {
    const declared = new Set<string>(cases.map(([key]) => key));
    const prefixes = DYNAMIC_KEYS.map((entry) => entry.prefix);

    const orphans = flatten(CATALOGUES.de).filter((key) => {
      const prefix = prefixes.find((candidate) => key.startsWith(`${candidate}.`));
      if (!prefix) return false;
      // Only direct children: `footprint.dimensions.x.y` would be a shape this
      // table does not describe, and complaining about it would be noise.
      if (key.slice(prefix.length + 1).includes('.')) return false;
      return !declared.has(key);
    });

    expect(orphans).toEqual([]);
  });
});

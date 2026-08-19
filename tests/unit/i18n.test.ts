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
  CONTRIBUTION_MODES,
  HELP_OFFER_STATUSES,
  IMPACT_CATEGORY_SLUGS,
  IMPACT_TRUST_STATES,
  LOCALES,
  NEED_AUDIENCES,
  NEED_STATUSES,
  NEED_URGENCIES,
  REACTION_TYPES,
  RECOGNITION_QUALITIES,
  VISIBILITY_LEVELS,
  taxonomyKey,
  type TaxonomyNamespace,
} from '@/lib/validation/enums';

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
  impactCategory: IMPACT_CATEGORY_SLUGS,
};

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

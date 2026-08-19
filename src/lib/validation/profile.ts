/**
 * Profile and onboarding input schemas.
 *
 * The taxonomy selections are bounded on purpose. An upper limit is not
 * bureaucracy: a profile that claims twenty interests says nothing, and an
 * unbounded array is an unbounded insert driven by a browser.
 */

import { z } from 'zod';
import {
  CONTRIBUTION_MODES,
  IMPACT_CATEGORY_SLUGS,
  LOCALES,
  VISIBILITY_LEVELS,
} from './enums';
import { displayNameSchema, optionalTextSchema, MAX_NAME_LENGTH } from './common';

export const MAX_INTERESTS = 8;
export const MAX_HELP_INTERESTS = 8;
export const MAX_CONTRIBUTION_MODES = 7;
export const MAX_LANGUAGES = 6;
export const MAX_MISSION_LENGTH = 280;

/** ISO 639-1. Broader than the interface locales — see the Phase 2 migration. */
export const languageCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{2}$/, { message: 'profile.errors.languageCode' });

const categorySlugSchema = z.enum(IMPACT_CATEGORY_SLUGS);

/**
 * A set of taxonomy values, not a list: duplicates are collapsed rather than
 * rejected, because a double-submitted checkbox is a UI accident and should
 * not become an error message in someone's face.
 */
function selectionSchema<T extends z.ZodType>(item: T, max: number) {
  return z
    .array(item)
    .max(max, { message: 'profile.errors.tooManySelected' })
    .transform((values) => [...new Set(values)] as z.infer<T>[]);
}

export const interestsSchema = selectionSchema(categorySlugSchema, MAX_INTERESTS);
export const helpInterestsSchema = selectionSchema(categorySlugSchema, MAX_HELP_INTERESTS);
export const contributionModesSchema = selectionSchema(
  z.enum(CONTRIBUTION_MODES),
  MAX_CONTRIBUTION_MODES,
);
export const languagesSchema = selectionSchema(languageCodeSchema, MAX_LANGUAGES);

/**
 * Voluntary location. Every field is optional and none of them is finer than a
 * city — the product has no field for a street address because it has no
 * reason to hold one.
 */
export const profileLocationSchema = z.object({
  city: optionalTextSchema(MAX_NAME_LENGTH),
  region: optionalTextSchema(MAX_NAME_LENGTH),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, { message: 'profile.errors.countryCode' })
    .or(z.literal(''))
    .transform((value) => (value === '' ? null : value))
    .nullable(),
});

/** Onboarding step 1 — "What matters to you?" */
export const onboardingInterestsSchema = z.object({
  interests: interestsSchema,
});

/** Onboarding step 2 — "How would you like to contribute?" */
export const onboardingContributionSchema = z.object({
  contributionModes: contributionModesSchema,
});

/**
 * Onboarding step 3 — "What kind of help could you use?"
 *
 * Structurally identical to step 1, and that is the point: the schema does not
 * treat needing help as a lesser or optional variant of offering it.
 */
export const onboardingHelpSchema = z.object({
  helpInterests: helpInterestsSchema,
});

/** Onboarding step 4 — who you are, and optionally where. */
export const onboardingIdentitySchema = z.object({
  displayName: displayNameSchema,
  mission: optionalTextSchema(MAX_MISSION_LENGTH),
  ...profileLocationSchema.shape,
  languages: languagesSchema,
});

/** The full profile edit form. */
export const profileEditSchema = z.object({
  displayName: displayNameSchema,
  mission: optionalTextSchema(MAX_MISSION_LENGTH),
  ...profileLocationSchema.shape,
  preferredLocale: z.enum(LOCALES),
  visibility: z.enum(VISIBILITY_LEVELS),
  /**
   * Lets a person stay reachable to people who already know them while
   * staying out of discovery surfaces. Separate from `visibility` because
   * "findable" and "viewable" are genuinely different questions.
   */
  isDiscoverable: z.boolean(),
  languages: languagesSchema,
  interests: interestsSchema,
  helpInterests: helpInterestsSchema,
  contributionModes: contributionModesSchema,
});
export type ProfileEditInput = z.infer<typeof profileEditSchema>;

/**
 * Parses the repeated fields of a `FormData` (checkbox groups post one entry
 * per checked box). Returns `[]` rather than `undefined` for an empty group,
 * which is what "I deselected everything" has to mean — otherwise clearing a
 * selection would silently keep the old one.
 */
export function formValues(form: FormData, key: string): string[] {
  return form.getAll(key).filter((value): value is string => typeof value === 'string');
}

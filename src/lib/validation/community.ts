/**
 * Community and Invisible Hero input schemas.
 *
 * The nomination schema is the one to read carefully. It accepts a name and an
 * email address belonging to a person who has not agreed to anything, typed by
 * somebody else — so it is deliberately the narrowest form in the product. It
 * takes no photo, no phone number, no relationship description and no
 * "anything else we should know".
 */

import { z } from 'zod';
import { COMMUNITY_TYPES, COMMUNITY_JOIN_POLICIES, VISIBILITY_LEVELS } from './enums';
import { MAX_NAME_LENGTH, optionalTextSchema, textSchema, uuidSchema } from './common';
import { emailSchema } from './auth';
import { MAX_QUALITIES, MAX_RECOGNITION_LENGTH, MIN_RECOGNITION_LENGTH } from './impact';

export const MAX_COMMUNITY_NAME_LENGTH = 120;
export const MAX_COMMUNITY_DESCRIPTION_LENGTH = 2_000;

/**
 * A URL-safe handle. Derived from the name when the person does not supply
 * one, because asking for a slug is asking someone to think about URLs at the
 * moment they are trying to start a parents' group.
 */
export const communitySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,60}$/, { message: 'community.errors.slug' });

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    // Strip diacritics so "Bürgerverein Köln" becomes "burgerverein-koln"
    // rather than losing the words entirely.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export const communitySchema = z.object({
  name: textSchema(MAX_COMMUNITY_NAME_LENGTH, { min: 2 }),
  slug: communitySlugSchema,
  description: optionalTextSchema(MAX_COMMUNITY_DESCRIPTION_LENGTH),
  communityType: z.enum(COMMUNITY_TYPES),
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
  visibility: z.enum(VISIBILITY_LEVELS),
  joinPolicy: z.enum(COMMUNITY_JOIN_POLICIES),
});
export type CommunityInput = z.infer<typeof communitySchema>;

export const communityMembershipSchema = z.object({
  communityId: uuidSchema,
  profileId: uuidSchema,
  /** What a moderator is doing to this membership. */
  action: z.enum(['approve', 'remove', 'promote', 'demote']),
});

/**
 * "Someone deserves recognition."
 *
 * Two shapes, because the person may or may not already be here. When they
 * are, this is an ordinary recognition addressed to their profile. When they
 * are not, it becomes a nomination that stays invisible to everyone but its
 * author until the person arrives and says yes.
 */
export const heroNominationSchema = z.object({
  nomineeName: textSchema(MAX_COMMUNITY_NAME_LENGTH, { min: 2 }),
  nomineeEmail: emailSchema,
  message: textSchema(MAX_RECOGNITION_LENGTH, { min: MIN_RECOGNITION_LENGTH }),
  qualities: z
    .array(z.string())
    .max(MAX_QUALITIES, { message: 'recognition.errors.tooManyQualities' })
    .transform((values) => [...new Set(values)]),
  /**
   * Fixed to `public` deliberately, and not offered as a choice.
   *
   * A nomination is written about somebody who cannot yet answer, so the
   * author is in no position to decide how far it travels. The visibility that
   * matters is the consent gate: nothing is visible to anyone until the person
   * it names grants it, and at that point it is theirs to withdraw.
   */
  visibility: z.literal('public').default('public'),
});
export type HeroNominationInput = z.infer<typeof heroNominationSchema>;

/**
 * Impact Story and Recognition input schemas.
 *
 * The privacy fields carry the most weight here. A story about a school
 * registration is also a story about someone's immigration status, and the
 * difference between "public" and "community only" is the difference between a
 * neighbour reading it and an employer finding it. Every one of these rules is
 * re-enforced by a database policy; this layer exists so a person gets a
 * sentence in their own language instead of a constraint violation.
 */

import { z } from 'zod';
import {
  BENEFICIARY_TYPES,
  IMPACT_CATEGORY_SLUGS,
  RECOGNITION_QUALITIES,
  VISIBILITY_LEVELS,
} from './enums';
import {
  MAX_NAME_LENGTH,
  optionalTextSchema,
  storySchema,
  textSchema,
  titleSchema,
  uuidSchema,
} from './common';

export const MAX_RECOGNITION_LENGTH = 2_000;
export const MIN_RECOGNITION_LENGTH = 10;
export const MAX_QUALITIES = 6;
export const MAX_PARTICIPANTS = 12;
export const MAX_MEDIA_PER_STORY = 6;
export const MAX_ALT_TEXT_LENGTH = 280;
export const MAX_BENEFICIARY_LABEL_LENGTH = 140;
export const MAX_PEOPLE_COUNT = 100_000;

/**
 * The date something happened.
 *
 * Bounded in the future because a story is a record of what already happened;
 * an impact dated next March is either a typo or an intention, and neither
 * belongs in the evidence.
 */
export const happenedOnSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'impact.errors.date' })
  .refine(
    (value) => {
      const date = new Date(`${value}T00:00:00Z`);
      if (Number.isNaN(date.getTime())) return false;
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      return date.getTime() <= tomorrow.getTime();
    },
    { message: 'impact.errors.dateInFuture' },
  )
  .or(z.literal(''))
  .transform((value) => (value === '' ? null : value))
  .nullable();

/**
 * Who benefited.
 *
 * `isAnonymous` is not a checkbox on top of the rest — it removes the ability
 * to name anyone. The schema mirrors the database check constraint: an
 * anonymous beneficiary carries no profile id and no label, so the identity
 * cannot leak through a query that forgot to filter.
 */
export const beneficiarySchema = z
  .object({
    beneficiaryType: z.enum(BENEFICIARY_TYPES),
    isAnonymous: z.boolean(),
    /** A person on the platform. Requires their consent before it is shown. */
    beneficiaryProfileId: uuidSchema.or(z.literal('')).transform((v) => v || null).nullable(),
    /** Non-identifying description, e.g. "a newly arrived family". */
    label: optionalTextSchema(MAX_BENEFICIARY_LABEL_LENGTH),
    peopleCount: z
      .union([z.literal(''), z.coerce.number().int().min(0).max(MAX_PEOPLE_COUNT)])
      .transform((value) => (value === '' ? null : value))
      .nullable(),
  })
  .refine((value) => !value.isAnonymous || (!value.beneficiaryProfileId && !value.label), {
    message: 'impact.errors.anonymousCannotBeNamed',
    path: ['label'],
  });
export type BeneficiaryInput = z.infer<typeof beneficiarySchema>;

export const participantSchema = z
  .object({
    participantProfileId: uuidSchema.or(z.literal('')).transform((v) => v || null).nullable(),
    label: optionalTextSchema(MAX_NAME_LENGTH),
  })
  .refine((value) => Boolean(value.participantProfileId || value.label), {
    message: 'impact.errors.participantNeedsSubject',
    path: ['label'],
  });

/**
 * The story itself.
 *
 * `community` visibility requires a community, because "visible to my
 * community" with no community named is a story with no audience — and the
 * database refuses it too.
 */
export const impactSchema = z
  .object({
    title: titleSchema,
    story: storySchema,
    categorySlug: z.enum(IMPACT_CATEGORY_SLUGS).or(z.literal('')).transform((v) => v || null).nullable(),
    secondaryCategorySlug: z
      .enum(IMPACT_CATEGORY_SLUGS)
      .or(z.literal(''))
      .transform((v) => v || null)
      .nullable(),
    communityId: uuidSchema.or(z.literal('')).transform((v) => v || null).nullable(),
    happenedOn: happenedOnSchema,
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
    /**
     * "Would you like someone to confirm this impact?" — the roadmap's prompt.
     * It only ever asks; it can never set the trust state, which is decided by
     * the person doing the confirming.
     */
    confirmationRequested: z.boolean(),
  })
  .refine((value) => value.visibility !== 'community' || value.communityId !== null, {
    message: 'impact.errors.communityRequired',
    path: ['communityId'],
  })
  .refine(
    (value) =>
      value.secondaryCategorySlug === null ||
      value.secondaryCategorySlug !== value.categorySlug,
    { message: 'impact.errors.duplicateCategory', path: ['secondaryCategorySlug'] },
  );
export type ImpactInput = z.infer<typeof impactSchema>;

/** Status transitions a client may ask for. `removed` is a moderation action. */
export const impactPublishSchema = z.object({
  status: z.enum(['draft', 'published', 'archived']),
});

/**
 * A recognition.
 *
 * Qualities are a set, capped at six, and there is deliberately no numeric
 * field anywhere in this schema. Reputation here is a sentence a human being
 * wrote, and the moment it becomes 4.8/5 it stops being one.
 */
export const recognitionSchema = z.object({
  recipientProfileId: uuidSchema,
  impactId: uuidSchema.or(z.literal('')).transform((v) => v || null).nullable(),
  needId: uuidSchema.or(z.literal('')).transform((v) => v || null).nullable(),
  message: textSchema(MAX_RECOGNITION_LENGTH, { min: MIN_RECOGNITION_LENGTH }),
  qualities: z
    .array(z.enum(RECOGNITION_QUALITIES))
    .max(MAX_QUALITIES, { message: 'recognition.errors.tooManyQualities' })
    .transform((values) => [...new Set(values)]),
  visibility: z.enum(VISIBILITY_LEVELS),
});
export type RecognitionInput = z.infer<typeof recognitionSchema>;

/** The two consent decisions a named person can make about themselves. */
export const consentDecisionSchema = z.enum(['granted', 'withdrawn']);

/**
 * A confirmation request.
 *
 * `organization_confirmed` is absent on purpose: organizations arrive in
 * Phase 12, and the database refuses that state today. Offering it in the
 * schema would mean the strongest-sounding claim was the one nothing checked.
 */
export const confirmationSchema = z.object({
  impactId: uuidSchema,
  state: z.enum(['beneficiary_confirmed', 'community_confirmed']),
});

export const mediaAltTextSchema = optionalTextSchema(MAX_ALT_TEXT_LENGTH);

/**
 * Need, Help Offer and conversation input schemas.
 *
 * A Need is first-class content, not a lesser object, and its schema says so:
 * it carries the same location, category and language machinery an Impact
 * Story does. The one field it has that a story does not is `isAnonymous`,
 * because asking is the side of this platform where being identified can cost
 * someone a job, a tenancy or a custody hearing.
 */

import { z } from 'zod';
import {
  HELP_OFFER_STATUSES,
  IMPACT_CATEGORY_SLUGS,
  NEED_AUDIENCES,
  NEED_STATUSES,
  NEED_URGENCIES,
  VISIBILITY_LEVELS,
  type HelpOfferStatus,
  type NeedStatus,
} from './enums';
import {
  MAX_NAME_LENGTH,
  optionalTextSchema,
  storySchema,
  textSchema,
  titleSchema,
  uuidSchema,
} from './common';
import { languageCodeSchema } from './profile';

export const MAX_NEED_LANGUAGES = 5;
export const MAX_OFFER_MESSAGE_LENGTH = 2_000;
export const MAX_CONVERSATION_MESSAGE_LENGTH = 2_000;

export const needSchema = z
  .object({
    title: titleSchema,
    description: storySchema,
    categorySlug: z
      .enum(IMPACT_CATEGORY_SLUGS)
      .or(z.literal(''))
      .transform((v) => v || null)
      .nullable(),
    communityId: uuidSchema.or(z.literal('')).transform((v) => v || null).nullable(),
    audience: z.enum(NEED_AUDIENCES),
    urgency: z.enum(NEED_URGENCIES),
    isRemote: z.boolean(),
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
    /** Languages the requester can be helped in. */
    languageCodes: z
      .array(languageCodeSchema)
      .max(MAX_NEED_LANGUAGES, { message: 'need.errors.tooManyLanguages' })
      .transform((values) => [...new Set(values)]),
    visibility: z.enum(VISIBILITY_LEVELS),
    /**
     * Separate from visibility, and the two combine rather than override.
     * A Need can be fully public *and* anonymous: the request has to be seen
     * to be answered, but the person asking does not have to be.
     */
    isAnonymous: z.boolean(),
  })
  .refine((value) => value.visibility !== 'community' || value.communityId !== null, {
    message: 'need.errors.communityRequired',
    path: ['communityId'],
  })
  .refine((value) => value.isRemote || value.city !== null || value.visibility === 'community', {
    // A local request nobody can locate cannot be matched to anyone nearby.
    message: 'need.errors.locationOrRemote',
    path: ['city'],
  });
export type NeedInput = z.infer<typeof needSchema>;

export const helpOfferSchema = z.object({
  needId: uuidSchema,
  message: optionalTextSchema(MAX_OFFER_MESSAGE_LENGTH),
});

export const needMessageSchema = z.object({
  helpOfferId: uuidSchema,
  body: textSchema(MAX_CONVERSATION_MESSAGE_LENGTH, { min: 1 }),
});

/**
 * The lifecycle, mirrored from the database.
 *
 * `supabase/migrations/*_help_workflow.sql` is the authority — a trigger
 * refuses anything not listed there, and refuses it for the wrong actor too.
 * This copy exists so the interface can render the right buttons without
 * guessing, and `tests/unit/need-workflow.test.ts` checks the two agree.
 */
export type OfferActor = 'helper' | 'requester';

export const HELP_OFFER_TRANSITIONS: Readonly<
  Record<HelpOfferStatus, Readonly<Partial<Record<HelpOfferStatus, readonly OfferActor[]>>>>
> = {
  offered: {
    accepted: ['requester'],
    declined: ['requester'],
    withdrawn: ['helper'],
  },
  accepted: {
    in_progress: ['helper', 'requester'],
    completed: ['helper', 'requester'],
    cancelled: ['requester'],
    withdrawn: ['helper'],
  },
  in_progress: {
    completed: ['helper', 'requester'],
    cancelled: ['requester'],
    withdrawn: ['helper'],
  },
  // Terminal.
  declined: {},
  completed: {},
  withdrawn: {},
  cancelled: {},
} as const;

export function canTransitionOffer(
  from: HelpOfferStatus,
  to: HelpOfferStatus,
  actor: OfferActor,
): boolean {
  return HELP_OFFER_TRANSITIONS[from][to]?.includes(actor) ?? false;
}

/** What this actor can do to an offer in this state, for rendering controls. */
export function offerActionsFor(
  from: HelpOfferStatus,
  actor: OfferActor,
): HelpOfferStatus[] {
  return (Object.keys(HELP_OFFER_TRANSITIONS[from]) as HelpOfferStatus[]).filter((to) =>
    canTransitionOffer(from, to, actor),
  );
}

export const helpOfferTransitionSchema = z.object({
  offerId: uuidSchema,
  status: z.enum(HELP_OFFER_STATUSES),
});

/** Need transitions. Only the person who asked may take any of them. */
export const NEED_TRANSITIONS: Readonly<Record<NeedStatus, readonly NeedStatus[]>> = {
  open: ['in_progress', 'resolved', 'closed', 'withdrawn'],
  in_progress: ['resolved', 'closed', 'withdrawn'],
  closed: ['open'],
  resolved: [],
  withdrawn: [],
} as const;

export function canTransitionNeed(from: NeedStatus, to: NeedStatus): boolean {
  return NEED_TRANSITIONS[from].includes(to);
}

export const needTransitionSchema = z.object({
  needId: uuidSchema,
  status: z.enum(NEED_STATUSES),
});

/**
 * Resolving a Need.
 *
 * The Impact Story is required, not optional: a resolved Need with nothing
 * attached is precisely where the loop would stop producing evidence, so the
 * database refuses it and so does this.
 */
export const needResolutionSchema = z.object({
  needId: uuidSchema,
  impactId: uuidSchema,
});

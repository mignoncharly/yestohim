import type { VisibilityLevel, ContentStatus } from '@/lib/validation/enums';

/**
 * What may be sent to a third-party model, and what may not.
 *
 * This is the most consequential decision in the moderation pipeline, so it
 * lives on its own, in a file with no network access, and is unit-tested.
 *
 * The roadmap asks for AI moderation of scams, exploitation, fake impact and
 * the rest. It does not say what to screen, and the obvious reading — screen
 * everything — would be the wrong one for this product specifically. The
 * stories here are about immigration status, health, debt, family courts and
 * children. Sending a *private* story of that kind to an external API is not a
 * safety measure; it is a disclosure, made without the person's knowledge, of
 * exactly the content they marked private.
 *
 * So the rule is:
 *
 *   1. **Content that is about to be visible to strangers is screened.**
 *      Public and published. It is already leaving the person's control, and
 *      screening it before it reaches a stranger is proportionate.
 *
 *   2. **Content anybody reported is screened**, whatever its visibility. A
 *      report means a human moderator is going to read it regardless; a
 *      machine pass first means they read fewer things, sooner.
 *
 *   3. **Nothing else is ever sent.** Private stories, community-only stories,
 *      drafts, conversations between two people, and anything at all belonging
 *      to somebody who has not published it stay inside this system.
 *
 * The consequence is a real limitation and worth naming: a scam conducted
 * entirely inside a private Need conversation is not caught by the machine.
 * It is caught by the person on the other end reporting it, which is the same
 * way it would be caught in a café.
 */
export type ScreeningTrigger = 'publication' | 'report';

export interface ScreenableContent {
  visibility: VisibilityLevel;
  status: ContentStatus | string;
}

export function mayScreen(
  content: ScreenableContent,
  trigger: ScreeningTrigger,
): boolean {
  // A report is a human already looking. Screening first only changes the
  // order in which a moderator reads things.
  if (trigger === 'report') return true;

  return content.visibility === 'public' && content.status === 'published';
}

/**
 * What actually leaves this system when screening happens.
 *
 * Title and body, and nothing else — no author id, no beneficiary, no
 * location, no community, no story id. The provider is asked to judge a piece
 * of text, and it gets a piece of text; correlating it with a person is
 * something only this system can do, and it does that locally with the verdict
 * that comes back.
 */
export function screeningPayload(content: {
  title?: string | null;
  body: string;
}): string {
  return [content.title, content.body].filter(Boolean).join('\n\n').slice(0, 8_000);
}

/**
 * The product-specific risks a general-purpose safety classifier does not
 * cover. These are the ones this platform is uniquely exposed to: it invites
 * strangers to help strangers with money, paperwork and children.
 */
export const RISK_CATEGORIES = [
  'scam',
  'fake_charity',
  'exploitation',
  'fake_impact',
  'political_manipulation',
  'discrimination',
] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];

/**
 * How confident the machine has to be before a human is asked to look.
 *
 * Deliberately not a number at which anything is *removed*. Nothing in this
 * pipeline removes anything: the highest consequence of a flag is that a
 * person reads the content sooner. The threshold only trades a moderator's
 * time against how much gets through unread.
 */
export const REVIEW_THRESHOLD = 0.6;

/**
 * Categories where a flag should reach a human quickly, regardless of score.
 *
 * These are the ones where being slow is worse than being wrong.
 */
export const URGENT_CATEGORIES: readonly string[] = [
  'sexual/minors',
  'self-harm/intent',
  'self-harm/instructions',
  'violence/graphic',
  'exploitation',
];

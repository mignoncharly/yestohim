/**
 * What the assistant may do, and what it may never do.
 *
 * Like `lib/moderation/scope.ts`, this has no network access and is unit
 * tested, because it is the part of the feature worth arguing with.
 *
 * The roadmap's list of prohibitions — do not invent beneficiaries, do not
 * invent outcomes, do not change privacy state, do not auto-confirm, do not
 * fabricate Recognition, do not publish — all reduce to one property: **the
 * assistant returns a suggestion and never performs an action.** A function
 * that returns data cannot publish anything. So the enforcement is structural
 * rather than a list of things the prompt asks the model not to do, and the
 * prompt asking nicely is the second line of defence, not the first.
 *
 * The one prohibition that is *not* structural is "do not invent outcomes",
 * because the assistant does rewrite prose for clarity, and a rewrite is
 * exactly where an invented fact arrives. That one needs a check, and it has
 * one: `addsClaims()` below.
 */

/**
 * When may a draft be sent to a third-party model?
 *
 * Phase 9 established that private content is never sent automatically. The
 * assistant is the deliberate exception and the difference is the word
 * *automatically*: this only ever runs on a draft, belonging to the person
 * asking, at the moment they press a button that says what it does.
 *
 * The three conditions are all necessary:
 *
 *   1. **The person asked.** No background enrichment, no "improving" on save.
 *   2. **It is their own text.** Never somebody else's story, never a
 *      conversation, never a Need somebody sent them.
 *   3. **It is not yet published.** Once something is published the assistant
 *      has nothing to offer that is worth another disclosure.
 */
export interface AssistableDraft {
  /** The person asking owns this draft. */
  isOwnDraft: boolean;
  status: string;
}

export function mayAssist(draft: AssistableDraft): boolean {
  return draft.isOwnDraft && draft.status === 'draft';
}

/**
 * What leaves this system.
 *
 * The title and the body the person is typing. Not their name, not their city,
 * not the beneficiary, not who they helped, not the category they already
 * chose, not the id of anything. The model is asked to read a paragraph, so it
 * receives a paragraph.
 */
export function assistPayload(draft: { title?: string | null; body: string }): string {
  return [draft.title, draft.body].filter(Boolean).join('\n\n').slice(0, 6_000);
}

/** The fields the assistant is allowed to have an opinion about. */
export const SUGGESTABLE_FIELDS = [
  'categorySlug',
  'secondaryCategorySlug',
  'beneficiaryType',
  'activity',
  'clarifiedStory',
] as const;
export type SuggestableField = (typeof SUGGESTABLE_FIELDS)[number];

/**
 * Fields the assistant must never be able to reach, even by accident.
 *
 * Checked against the parsed response rather than trusted from the prompt. If
 * a future model returns `{ visibility: 'public' }` because a future prompt
 * template mentioned visibility, this drops it on the floor instead of letting
 * it near a form that has a visibility control.
 */
export const FORBIDDEN_FIELDS: readonly string[] = [
  'visibility',
  'status',
  'consentState',
  'consent_state',
  'trustState',
  'trust_state',
  'beneficiaryProfileId',
  'beneficiary_profile_id',
  'isAnonymous',
  'is_anonymous',
  'authorId',
  'author_id',
  'peopleCount',
  'people_count',
];

export function stripForbidden<T extends Record<string, unknown>>(suggestion: T): Partial<T> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(suggestion)) {
    if (FORBIDDEN_FIELDS.includes(key)) continue;
    if (!SUGGESTABLE_FIELDS.includes(key as SuggestableField)) continue;
    clean[key] = value;
  }
  return clean as Partial<T>;
}

/**
 * Does a rewrite assert something the original did not?
 *
 * The roadmap allows "improving clarity while preserving meaning" and forbids
 * inventing outcomes, which are the same operation separated only by how much
 * was added. A model asked to make a paragraph clearer will, given the chance,
 * turn "I helped them with the form" into "I helped them successfully complete
 * their school registration" — fluent, plausible, and a claim about a child's
 * education that nobody made.
 *
 * This is a blunt instrument on purpose. It looks for numbers and for a small
 * set of outcome words that appear in the rewrite and not in the source. It
 * will not catch every invention. It catches the two that matter most here —
 * quantities, and the claim that something *worked* — and it fails towards
 * showing the person their own words back.
 */
/**
 * Stems rather than whole words, because a model that is told not to claim an
 * outcome in the past tense will happily claim it in the infinitive: "helped
 * them to obtain the registration" asserts the registration was obtained just
 * as firmly as "obtained the registration".
 */
const OUTCOME_WORDS = [
  // English
  'success', 'complet', 'solved', 'resolv', 'approv', 'accepted', 'granted',
  'secured', 'achiev', 'thanks to', 'as a result', 'now has', 'now have',
  'finally',
  // German
  'erfolgreich', 'abgeschlossen', 'gelöst', 'genehmig', 'angenommen',
  'bewillig', 'erreicht', 'dank', 'endlich', 'daraufhin',
  // French
  'succès', 'réussi', 'terminé', 'résol', 'approuv', 'accept', 'obten',
  'grâce à', 'enfin', 'finalement',
];

export const BENEFICIARY_TYPES = [
  'individual',
  'family',
  'group',
  'organization',
  'community',
  'unknown',
] as const;

export interface AssistSuggestion {
  categorySlug: string | null;
  secondaryCategorySlug: string | null;
  beneficiaryType: (typeof BENEFICIARY_TYPES)[number] | null;
  /** A short phrase naming what was done, e.g. "administrative guidance". */
  activity: string | null;
  /**
   * The person's own story, made clearer. Null whenever the model changed the
   * meaning, was unavailable, or had nothing to improve — the form then shows
   * what they wrote, which was never broken.
   */
  clarifiedStory: string | null;
  /** True when the provider could not be reached. Not an error the user sees. */
  unavailable?: boolean;
}

export const NO_SUGGESTION: AssistSuggestion = {
  categorySlug: null,
  secondaryCategorySlug: null,
  beneficiaryType: null,
  activity: null,
  clarifiedStory: null,
};

/**
 * Everything the model returns passes through here before anybody sees it.
 *
 * Lives beside the other rules rather than in the module that makes the network
 * call, for the same reason `gateFor` lives apart from the session reader: the
 * interesting cases are all "the model returned something it should not have",
 * and those are far easier to construct than to provoke.
 */
export function sanitise(
  raw: Record<string, unknown>,
  input: { body: string; title?: string | null; categorySlugs: string[] },
): AssistSuggestion {
  const clean = stripForbidden(raw);

  const category = asSlug(clean.categorySlug, input.categorySlugs);
  const secondary = asSlug(clean.secondaryCategorySlug, input.categorySlugs);

  const beneficiaryType =
    typeof clean.beneficiaryType === 'string' &&
    (BENEFICIARY_TYPES as readonly string[]).includes(clean.beneficiaryType)
      ? (clean.beneficiaryType as AssistSuggestion['beneficiaryType'])
      : null;

  const activity =
    typeof clean.activity === 'string' && clean.activity.trim().length > 0
      ? clean.activity.trim().slice(0, 80)
      : null;

  // A rewrite is only offered when it says the same thing. Anything else and
  // the person keeps their own words, which is the safe direction to fail in:
  // the worst case is that a helpful feature did nothing.
  let clarified: string | null = null;
  if (typeof clean.clarifiedStory === 'string' && clean.clarifiedStory.trim().length > 0) {
    const candidate = clean.clarifiedStory.trim();
    if (!addsClaims(input.body, candidate)) clarified = candidate;
  }

  return {
    categorySlug: category,
    // A secondary category identical to the primary is noise, not a second
    // opinion.
    secondaryCategorySlug: secondary === category ? null : secondary,
    beneficiaryType,
    activity,
    clarifiedStory: clarified,
  };
}

function asSlug(value: unknown, allowed: string[]): string | null {
  return typeof value === 'string' && allowed.includes(value) ? value : null;
}

export function addsClaims(original: string, rewrite: string): boolean {
  const from = original.toLowerCase();
  const to = rewrite.toLowerCase();

  // A number in the rewrite that is not in the source is a fabricated
  // quantity: how many people, how many hours, how many euros.
  const numbersIn = (text: string) => new Set(text.match(/\d+/g) ?? []);
  const originalNumbers = numbersIn(from);
  for (const number of numbersIn(to)) {
    if (!originalNumbers.has(number)) return true;
  }

  for (const word of OUTCOME_WORDS) {
    if (to.includes(word) && !from.includes(word)) return true;
  }

  // A rewrite substantially longer than the source is adding something, even
  // if this cannot say what. Clarity is usually shorter.
  //
  // The floor matters: 1.6× of a thirty-character sentence is four extra
  // words, which is ordinary rephrasing. 1.6× of a real story is a paragraph
  // nobody wrote. Below the floor the word and number checks above are doing
  // the work.
  if (original.length >= 120 && rewrite.length > original.length * 1.6) return true;

  return false;
}

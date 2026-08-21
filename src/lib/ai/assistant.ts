import 'server-only';

import { z } from 'zod';
import { openAiKey } from '@/lib/env';
import { recordIncident } from '@/lib/observability';
import {
  BENEFICIARY_TYPES,
  NO_SUGGESTION,
  assistPayload,
  mayAssist,
  sanitise,
  type AssistSuggestion,
  type AssistableDraft,
} from './scope';

export {
  BENEFICIARY_TYPES,
  NO_SUGGESTION,
  sanitise,
  type AssistSuggestion,
} from './scope';

/**
 * The Impact Assistant.
 *
 * The roadmap's example is a person writing:
 *
 *   > J'ai aidé une famille camerounaise arrivée récemment en Allemagne à
 *   > inscrire leur enfant à l'école.
 *
 * and the assistant suggesting integration, education, family, administrative
 * guidance. That is the whole job: reading one sentence somebody typed and
 * proposing which boxes it belongs in, so filling in a taxonomy stops being an
 * obstacle between having helped someone and saying so.
 *
 * Three properties make this safe rather than merely careful:
 *
 *   1. **It returns data, never performs an action.** There is no code path
 *      from here to a write. The prohibitions on publishing, confirming and
 *      changing privacy are not enforced by asking the model nicely; they are
 *      enforced by this function having no ability to do any of it.
 *
 *   2. **Suggestions are constrained to values that already exist.** Category
 *      slugs come from the database and are validated on the way back, so the
 *      model cannot invent a category, and a hallucinated one is dropped
 *      rather than shown.
 *
 *   3. **A rewrite that adds a claim is discarded**, not shown with a warning.
 *      See `addsClaims` — this is the one prohibition that needed a check
 *      instead of an absence.
 *
 * When the provider is unreachable the person gets the form they already had.
 * A degraded assistant is a form; that is the point of adding it last.
 */

const COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';

const responseSchema = z.object({
  categorySlug: z.string().nullable(),
  secondaryCategorySlug: z.string().nullable(),
  beneficiaryType: z.string().nullable(),
  activity: z.string().nullable(),
  clarifiedStory: z.string().nullable(),
});

export interface AssistInput extends AssistableDraft {
  title?: string | null;
  body: string;
  /** Active category slugs, read from the database by the caller. */
  categorySlugs: string[];
  /** The language the person is writing in, so a rewrite stays in it. */
  locale: string;
}

export async function suggestForDraft(input: AssistInput): Promise<AssistSuggestion> {
  if (!mayAssist(input)) return NO_SUGGESTION;

  const key = openAiKey();
  if (!key) {
    // "No suggestions" and "no provider" look identical on screen, which is
    // right for the person and wrong for whoever is running the deployment.
    await recordIncident('openai', 'missing_key', 'assistant skipped');
    return { ...NO_SUGGESTION, unavailable: true };
  }

  const text = assistPayload(input);
  // Below a sentence or two there is nothing to categorise, and asking anyway
  // invites the model to guess from three words.
  if (text.trim().length < 40) return NO_SUGGESTION;

  try {
    const response = await fetch(COMPLETIONS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: 'gpt-5-mini',
        messages: [
          { role: 'system', content: systemPrompt(input.categorySlugs, input.locale) },
          { role: 'user', content: text },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'impact_suggestion',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                categorySlug: { type: ['string', 'null'], enum: [...input.categorySlugs, null] },
                secondaryCategorySlug: {
                  type: ['string', 'null'],
                  enum: [...input.categorySlugs, null],
                },
                beneficiaryType: {
                  type: ['string', 'null'],
                  enum: [...BENEFICIARY_TYPES, null],
                },
                activity: { type: ['string', 'null'] },
                clarifiedStory: { type: ['string', 'null'] },
              },
              required: [
                'categorySlug',
                'secondaryCategorySlug',
                'beneficiaryType',
                'activity',
                'clarifiedStory',
              ],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (!response.ok) return { ...NO_SUGGESTION, unavailable: true };

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      await recordIncident('openai', 'malformed_response', 'assistant returned no content');
      return { ...NO_SUGGESTION, unavailable: true };
    }

    const parsed = responseSchema.safeParse(JSON.parse(content));
    if (!parsed.success) {
      await recordIncident('openai', 'malformed_response', 'assistant failed the schema');
      return NO_SUGGESTION;
    }

    return sanitise(parsed.data, input);
  } catch (cause) {
    await recordIncident(
      'openai',
      'timeout',
      cause instanceof Error ? cause.message : 'assistant request failed',
    );
    return { ...NO_SUGGESTION, unavailable: true };
  }
}

function systemPrompt(categorySlugs: string[], locale: string): string {
  return [
    'You help someone file a short account of help they gave on a mutual-aid',
    'platform. They have already written it. Your job is to propose which',
    'existing categories it belongs to — nothing else.',
    '',
    `Available category slugs: ${categorySlugs.join(', ')}.`,
    `Beneficiary types: ${BENEFICIARY_TYPES.join(', ')}.`,
    '',
    'Rules, in order of importance:',
    '',
    '1. Never state anything the author did not. If they did not say whether it',
    '   worked, it is not known whether it worked. If they did not give a',
    '   number, there is no number. An account of help that failed is still a',
    '   valid account.',
    '2. Use null rather than guessing. A wrong category is worse than no',
    '   category, because they will accept it without reading it.',
    '3. `activity` is a short neutral phrase for what was done, at most five',
    '   words, e.g. "administrative guidance", "language interpretation",',
    '   "transport". Not an assessment, not praise.',
    '4. `clarifiedStory` may fix grammar, remove repetition and tighten',
    '   sentences. It must not add facts, add outcomes, add adjectives of',
    '   praise, or make the author sound more impressive. If the text is',
    `   already clear, return null. Keep it in the author's language (${locale}).`,
    '5. Never mention who the beneficiary is beyond the type. Do not name',
    '   anybody, do not describe nationality, health, immigration status or',
    '   religion even when the text does.',
    '',
    'The author reviews everything you return and can reject all of it.',
  ].join('\n');
}

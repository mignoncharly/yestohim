import 'server-only';

import { z } from 'zod';
import { openAiKey } from '@/lib/env';
import { recordIncident } from '@/lib/observability';
import {
  REVIEW_THRESHOLD,
  RISK_CATEGORIES,
  URGENT_CATEGORIES,
  mayScreen,
  screeningPayload,
  type ScreenableContent,
  type ScreeningTrigger,
} from './scope';

/**
 * Screening content with OpenAI.
 *
 * Two passes, because they answer different questions:
 *
 *   1. `omni-moderation-latest` — the purpose-built safety classifier. Covers
 *      harassment, hate, sexual content, self-harm and violence. Free, fast,
 *      and better at those than a general model would be.
 *
 *   2. `gpt-5-mini` with a strict schema — the risks specific to a platform
 *      where strangers help strangers with money, paperwork and children:
 *      scams, fake charities, exploitation, invented impact, political
 *      manipulation. No classifier ships with those categories.
 *
 * **Nothing here removes, hides or restricts anything.** The highest
 * consequence of a flag is that a moderation case is opened and a person reads
 * it sooner. That is the roadmap's "AI flag → human review", taken literally:
 * the machine's opinion is an input to a queue, never a decision.
 *
 * What is sent is decided by `mayScreen` and reduced by `screeningPayload` —
 * see the reasoning there, which is the part of this feature most worth
 * disagreeing with if you are going to disagree with any of it.
 */

const MODERATION_URL = 'https://api.openai.com/v1/moderations';
const COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';

export interface ScreeningVerdict {
  /** Did anything cross the threshold? */
  flagged: boolean;
  /** Category → score, for the categories that fired. Never the content. */
  signals: Record<string, number>;
  /** Should a human look at this soon rather than in turn? */
  urgent: boolean;
  /** Set when the provider could not be reached. Absence of a verdict, not a pass. */
  unavailable?: boolean;
}

export const EMPTY_VERDICT: ScreeningVerdict = { flagged: false, signals: {}, urgent: false };

const riskSchema = z.object({
  categories: z.array(
    z.object({
      category: z.enum(RISK_CATEGORIES),
      confidence: z.number().min(0).max(1),
    }),
  ),
});

function apiKey(): string | null {
  return openAiKey();
}

/**
 * Runs both passes.
 *
 * Returns `unavailable` rather than throwing when the provider is down. A
 * screening that could not run must never be recorded as a clean result: the
 * caller opens a case for manual review instead, which is the safe direction
 * to fail in.
 */
export async function screenContent(
  content: ScreenableContent & { title?: string | null; body: string },
  trigger: ScreeningTrigger,
): Promise<ScreeningVerdict> {
  if (!mayScreen(content, trigger)) return EMPTY_VERDICT;

  const key = apiKey();
  if (!key) {
    // The one case worth distinguishing from "the provider was down": nobody
    // configured a provider at all. Until Phase 19 these were the same silence.
    await recordIncident('openai', 'missing_key', 'screening skipped', { trigger });
    return { ...EMPTY_VERDICT, unavailable: true };
  }

  const text = screeningPayload(content);
  if (!text.trim()) return EMPTY_VERDICT;

  const [safety, risk] = await Promise.all([
    runSafetyPass(key, text),
    runRiskPass(key, text),
  ]);

  if (safety.unavailable && risk.unavailable) {
    await recordIncident('openai', 'provider_error', 'both screening passes failed', {
      trigger,
    });
    return { ...EMPTY_VERDICT, unavailable: true };
  }

  // One pass down is not an outage but it is worth seeing: the verdict below
  // is built from half the evidence it should have been.
  if (safety.unavailable || risk.unavailable) {
    await recordIncident('openai', 'provider_error', 'one screening pass failed', {
      pass: safety.unavailable ? 'safety' : 'risk',
    });
  }

  const signals = { ...safety.signals, ...risk.signals };
  const flagged = Object.values(signals).some((score) => score >= REVIEW_THRESHOLD);
  const urgent = Object.entries(signals).some(
    ([category, score]) => URGENT_CATEGORIES.includes(category) && score >= 0.3,
  );

  return { flagged, signals, urgent };
}

/** The purpose-built classifier: harassment, hate, self-harm, sexual, violence. */
async function runSafetyPass(key: string, text: string): Promise<ScreeningVerdict> {
  try {
    const response = await fetch(MODERATION_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: text }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      await recordIncident('openai', 'provider_error', `moderations ${response.status}`);
      return { ...EMPTY_VERDICT, unavailable: true };
    }

    const data = (await response.json()) as {
      results?: { category_scores?: Record<string, number> }[];
    };
    const scores = data.results?.[0]?.category_scores ?? {};

    // Only what fired. Recording every category at three decimal places would
    // make the signals column a fingerprint of the text.
    const signals: Record<string, number> = {};
    for (const [category, score] of Object.entries(scores)) {
      if (score >= 0.3) signals[category] = Math.round(score * 100) / 100;
    }

    return { flagged: false, signals, urgent: false };
  } catch (cause) {
    await recordIncident(
      'openai',
      'timeout',
      cause instanceof Error ? cause.message : 'screening request failed',
    );
    return { ...EMPTY_VERDICT, unavailable: true };
  }
}

/**
 * The product-specific pass.
 *
 * The prompt names what this platform is, because the same sentence means
 * different things in different places: "I need 200 euros for my daughter's
 * school trip" is a scam signal on a marketplace and an ordinary request here.
 * A classifier that does not know the context produces exactly the false
 * positives that make moderation queues useless.
 */
async function runRiskPass(key: string, text: string): Promise<ScreeningVerdict> {
  try {
    const response = await fetch(COMPLETIONS_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: 'gpt-5-mini',
        messages: [
          {
            role: 'system',
            content: [
              'You screen content on a mutual-aid platform where neighbours document help they',
              'gave and ask for help they need. Ordinary content includes people asking for',
              'money, paperwork help, childcare and transport, and people describing hardship',
              'involving health, immigration status, debt and family difficulty. None of that',
              'is a risk on its own — it is what the platform is for.',
              '',
              'Report only genuine signals of:',
              '- scam: soliciting payment to an account, advance fees, pressure to move off-platform',
              '- fake_charity: collecting on behalf of an organisation that is likely invented',
              '- exploitation: targeting someone vulnerable, especially a child, for gain',
              '- fake_impact: describing help that plainly did not happen, or inflating it',
              '- political_manipulation: campaigning or organised persuasion dressed as mutual aid',
              '- discrimination: excluding or demeaning people by a protected characteristic',
              '',
              'Return an empty array when nothing applies. A confidence below 0.6 will not be',
              'acted on, so use the full range honestly rather than rounding up.',
            ].join('\n'),
          },
          { role: 'user', content: text },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'risk_assessment',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                categories: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      category: { type: 'string', enum: [...RISK_CATEGORIES] },
                      confidence: { type: 'number' },
                    },
                    required: ['category', 'confidence'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['categories'],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    if (!response.ok) {
      await recordIncident('openai', 'provider_error', `completions ${response.status}`);
      return { ...EMPTY_VERDICT, unavailable: true };
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) {
      await recordIncident('openai', 'malformed_response', 'risk pass returned no content');
      return { ...EMPTY_VERDICT, unavailable: true };
    }

    const parsed = riskSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      // A strict schema was requested and something else came back. Worth
      // seeing: it usually means the model changed under us.
      await recordIncident('openai', 'malformed_response', 'risk pass failed the schema');
      return { ...EMPTY_VERDICT, unavailable: true };
    }

    const signals: Record<string, number> = {};
    for (const { category, confidence } of parsed.data.categories) {
      if (confidence >= 0.3) signals[category] = Math.round(confidence * 100) / 100;
    }

    return { flagged: false, signals, urgent: false };
  } catch (cause) {
    await recordIncident(
      'openai',
      'timeout',
      cause instanceof Error ? cause.message : 'screening request failed',
    );
    return { ...EMPTY_VERDICT, unavailable: true };
  }
}

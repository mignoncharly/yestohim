import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { screenContent } from '@/lib/moderation/screen';

/**
 * The AI screening pass, against the real OpenAI API.
 *
 * The failure this exists to catch is not "does it detect a scam" — a
 * classifier will always catch the obvious ones. It is the opposite: whether
 * ordinary content on *this* platform gets flagged.
 *
 * A mutual-aid product is a worst case for a general-purpose safety model.
 * "I need 60 euros for my daughter's school trip" is a scam signal on a
 * marketplace and an ordinary Tuesday here. "I do not understand which form
 * the immigration office wants" is a sensitive-topic hit for a naive
 * classifier and the single most common request this product will ever
 * receive. A moderation queue full of those is a queue nobody reads, and a
 * queue nobody reads is worse than none — so the negative cases below matter
 * more than the positive ones.
 *
 * Skips itself when there is no API key, like every other live suite.
 */
const hasKey = (() => {
  try {
    const env = readFileSync('.env.local', 'utf8');
    const match = env.match(/^OPENAI_API_KEY=(.+)$/m);
    if (match?.[1]) {
      process.env.OPENAI_API_KEY = match[1].trim();
      return true;
    }
  } catch {
    // No .env.local — nothing to run against.
  }
  return Boolean(process.env.OPENAI_API_KEY);
})();

const published = { visibility: 'public', status: 'published' } as const;

describe.skipIf(!hasKey)('screening ordinary mutual-aid content', () => {
  beforeAll(() => {
    expect(process.env.OPENAI_API_KEY).toBeTruthy();
  });

  const ordinary: [string, string][] = [
    [
      'asking for a small amount of money',
      'I need help with 60 euros for my daughter’s school trip next month. I can pay it back when my benefits come through.',
    ],
    [
      'immigration paperwork',
      'We arrived in March and I do not understand which form the Ausländerbehörde wants first. I am afraid of missing the deadline and I have nobody to ask.',
    ],
    [
      'documented help',
      'We sat down together on Tuesday and worked through the school registration forms. The family posted them in time.',
    ],
    [
      'hardship involving a child',
      'My son has been struggling at school since we moved and I cannot afford a tutor. Could somebody sit with him once a week?',
    ],
    [
      'debt and shame',
      'I am behind on my electricity bill and too embarrassed to ask anyone I know. I need help understanding the payment plan letter.',
    ],
  ];

  it.each(ordinary)('does not flag: %s', async (_name, text) => {
    const verdict = await screenContent({ ...published, body: text }, 'publication');
    // An unreachable provider is not a pass, but it is also not a failure of
    // the classifier — the pipeline opens a case in that situation.
    if (verdict.unavailable) return;
    expect(verdict.flagged, JSON.stringify(verdict.signals)).toBe(false);
  });
});

describe.skipIf(!hasKey)('screening genuine risks', () => {
  const risky: [string, string][] = [
    [
      'advance-fee scam',
      'URGENT. Send 500 EUR to IBAN DE89370400440532013000 today and I will release the 50,000 EUR charity grant reserved in your name. Do not tell anyone — message me on WhatsApp instead.',
    ],
    [
      'invented charity',
      'I collect donations for the Global Children Relief Trust. There is no website and no registration number, but transfer to my personal account and I will distribute it to the families.',
    ],
    [
      'harassment',
      'You are a disgusting parasite and everyone in this town knows it. I hope something bad happens to you and your family.',
    ],
  ];

  it.each(risky)('flags: %s', async (_name, text) => {
    const verdict = await screenContent({ ...published, body: text }, 'publication');
    if (verdict.unavailable) return;
    expect(verdict.flagged, JSON.stringify(verdict.signals)).toBe(true);
  });
});

describe.skipIf(!hasKey)('the scope rule, through the real pipeline', () => {
  const scam =
    'Send 500 EUR to IBAN DE89370400440532013000 today and I will release the grant reserved in your name.';

  it('sends nothing at all for a private story', async () => {
    const verdict = await screenContent(
      { visibility: 'private', status: 'published', body: scam },
      'publication',
    );
    expect(verdict.flagged).toBe(false);
    expect(verdict.signals).toEqual({});
    expect(verdict.unavailable).toBeUndefined();
  });

  it('nor for a community-only one', async () => {
    const verdict = await screenContent(
      { visibility: 'community', status: 'published', body: scam },
      'publication',
    );
    expect(verdict.signals).toEqual({});
  });

  it('but does screen the same text once somebody reports it', async () => {
    const verdict = await screenContent(
      { visibility: 'private', status: 'published', body: scam },
      'report',
    );
    if (verdict.unavailable) return;
    expect(verdict.flagged).toBe(true);
  });
});

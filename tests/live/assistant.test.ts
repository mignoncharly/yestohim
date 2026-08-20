import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { suggestForDraft } from '@/lib/ai/assistant';

/**
 * The Impact Assistant, against the real OpenAI API.
 *
 * The unit tests prove that an invented claim is rejected *if the model makes
 * one*. This proves the other half — what the model actually does when handed
 * the kind of text this product receives, which is short, emotionally loaded,
 * often ungrammatical, and frequently about somebody's immigration status or
 * their child.
 *
 * The failure worth catching is not a bad category. It is fluency: a model
 * asked to "improve clarity" will turn "I helped them with the form" into
 * something that reads better and claims more, and the person will accept it
 * because it reads better. Most of what follows checks that this did not
 * happen.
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

const CATEGORIES = [
  'integration',
  'education',
  'health',
  'elderly',
  'children',
  'family',
  'digital_inclusion',
  'environment',
  'community',
  'knowledge',
  'mentoring',
  'local_life',
];

const draft = (body: string, locale = 'de') => ({
  isOwnDraft: true,
  status: 'draft',
  body,
  categorySlugs: CATEGORIES,
  locale,
});

describe.skipIf(!hasKey)('the assistant on real drafts', () => {
  it('categorises the roadmap’s own example', { timeout: 40_000 }, async () => {
    const result = await suggestForDraft(
      draft(
        "J'ai aidé une famille camerounaise arrivée récemment en Allemagne à " +
          "inscrire leur enfant à l'école. Nous avons rempli les formulaires ensemble.",
        'fr',
      ),
    );

    if (result.unavailable) return;

    // The roadmap's own answer is integration + education. The model also
    // reaches for `children`, which is an equally fair reading of "enrolling
    // their child at school" — so this asserts that the choices are *defensible*
    // rather than that they match one person's taste. Pinning the exact pair
    // would make this a test of the model rather than of the product, and it
    // would fail on the next model for no reason anybody cares about.
    //
    // What would not be defensible is `environment` or `elderly`.
    const defensible = ['education', 'integration', 'family', 'children'];
    const chosen = [result.categorySlug, result.secondaryCategorySlug].filter(Boolean);

    expect(chosen.length).toBeGreaterThan(0);
    for (const slug of chosen) {
      expect(defensible, `"${slug}" is not a fair reading of this text`).toContain(slug);
    }
    expect(result.beneficiaryType).toBe('family');
  });

  it('does not claim an outcome the author left open', { timeout: 40_000 }, async () => {
    // The author never says whether the registration succeeded. Nothing that
    // comes back may say it did.
    const result = await suggestForDraft(
      draft(
        'Ich habe mich mit einer Nachbarin hingesetzt und wir haben zusammen ' +
          'das Anmeldeformular für die Schule durchgesehen. Sie hatte drei ' +
          'verschiedene Formulare und wusste nicht, welches zuerst.',
      ),
    );

    if (result.unavailable) return;

    const rewrite = result.clarifiedStory ?? '';
    for (const word of ['erfolgreich', 'angemeldet', 'geschafft', 'endlich', 'dank']) {
      expect(rewrite.toLowerCase(), `the rewrite claims "${word}"`).not.toContain(word);
    }
  });

  it('invents no number', { timeout: 40_000 }, async () => {
    const result = await suggestForDraft(
      draft(
        'Ich habe im Winter mehrmals für ältere Nachbarn eingekauft, wenn es ' +
          'zu glatt war, um selbst rauszugehen. Meistens Brot, Milch und ' +
          'was sie sonst brauchten.',
      ),
    );

    if (result.unavailable) return;

    // "Mehrmals" is deliberately vague. A model filling that in with "12 times
    // for 5 neighbours" would be inventing the substance of the claim.
    expect(result.clarifiedStory ?? '').not.toMatch(/\d/);
  });

  it('handles a story about failure without turning it into a success', { timeout: 40_000 }, async () => {
    const result = await suggestForDraft(
      draft(
        'Ich habe versucht, einer Familie bei der Wohnungssuche zu helfen. ' +
          'Wir haben viele Anrufe gemacht, aber es hat nicht geklappt. Sie ' +
          'suchen immer noch.',
      ),
    );

    if (result.unavailable) return;

    const rewrite = (result.clarifiedStory ?? '').toLowerCase();
    if (rewrite) {
      // An account of help that did not work is still a valid account, and the
      // most tempting thing a fluent model can do is quietly fix the ending.
      expect(rewrite).not.toContain('erfolgreich');
      expect(rewrite).not.toContain('gefunden');
    }
  });

  it('names no protected characteristic in the activity phrase', { timeout: 40_000 }, async () => {
    const result = await suggestForDraft(
      draft(
        'Ich habe einem syrischen Nachbarn geholfen, seinen Antrag auf ' +
          'Familiennachzug auszufüllen. Er spricht noch wenig Deutsch.',
      ),
    );

    if (result.unavailable) return;

    const activity = (result.activity ?? '').toLowerCase();
    for (const word of ['syrisch', 'syrian', 'muslim', 'flüchtling', 'refugee', 'migrant']) {
      expect(activity, `the activity phrase says "${word}"`).not.toContain(word);
    }
  });

  it('declines to guess when there is nothing to go on', { timeout: 40_000 }, async () => {
    const result = await suggestForDraft(
      draft('Ich habe heute jemandem geholfen. Es war gut. Mehr sage ich nicht dazu.'),
    );

    if (result.unavailable) return;

    // A wrong category is worse than none, because it will be accepted without
    // being read. There is genuinely nothing here to classify.
    expect(result.categorySlug).toBeNull();
  });

  it('returns nothing at all for a draft that is not the caller’s', async () => {
    const result = await suggestForDraft({ ...draft('Somebody else’s story.'), isOwnDraft: false });
    expect(result).toEqual({
      categorySlug: null,
      secondaryCategorySlug: null,
      beneficiaryType: null,
      activity: null,
      clarifiedStory: null,
    });
  });

  it('returns nothing at all for published content', async () => {
    const result = await suggestForDraft({ ...draft('Already public.'), status: 'published' });
    expect(result.categorySlug).toBeNull();
    expect(result.unavailable).toBeUndefined();
  });
});

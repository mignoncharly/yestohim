import { describe, expect, it } from 'vitest';
import {
  FORBIDDEN_FIELDS,
  addsClaims,
  assistPayload,
  mayAssist,
  sanitise,
  stripForbidden,
} from '@/lib/ai/scope';

/**
 * The assistant's prohibitions, tested where they are enforced rather than
 * where they are promised. Every case below is "the model returned something
 * it should not have" — far easier to construct than to provoke, and the only
 * kind of failure that matters here.
 */

describe('mayAssist', () => {
  it('helps somebody with their own draft', () => {
    expect(mayAssist({ isOwnDraft: true, status: 'draft' })).toBe(true);
  });

  it('refuses somebody else’s draft', () => {
    // The assistant is the one place private text is deliberately sent to a
    // third party. It stays deliberate only while it is the author's own text.
    expect(mayAssist({ isOwnDraft: false, status: 'draft' })).toBe(false);
  });

  it('refuses published content', () => {
    expect(mayAssist({ isOwnDraft: true, status: 'published' })).toBe(false);
  });

  it('refuses archived and removed content', () => {
    expect(mayAssist({ isOwnDraft: true, status: 'archived' })).toBe(false);
    expect(mayAssist({ isOwnDraft: true, status: 'removed' })).toBe(false);
  });
});

describe('assistPayload', () => {
  it('sends the title and body and nothing else', () => {
    const payload = assistPayload({ title: 'A title', body: 'A body.' });
    expect(payload).toBe('A title\n\nA body.');
  });

  it('handles a missing title', () => {
    expect(assistPayload({ title: null, body: 'Only a body.' })).toBe('Only a body.');
  });

  it('caps what can leave', () => {
    expect(assistPayload({ body: 'x'.repeat(10_000) })).toHaveLength(6_000);
  });
});

describe('stripForbidden', () => {
  it('drops a suggested visibility', () => {
    // The roadmap's "AI must not change privacy state", enforced against the
    // response rather than trusted from the prompt.
    const clean = stripForbidden({ categorySlug: 'education', visibility: 'public' });
    expect(clean).toEqual({ categorySlug: 'education' });
  });

  it('drops a suggested consent or trust state', () => {
    const clean = stripForbidden({
      activity: 'transport',
      consent_state: 'granted',
      trust_state: 'beneficiary_confirmed',
    });
    expect(clean).toEqual({ activity: 'transport' });
  });

  it('drops an invented beneficiary identity', () => {
    const clean = stripForbidden({
      beneficiaryType: 'family',
      beneficiary_profile_id: '00000000-0000-4000-8000-000000000001',
      peopleCount: 12,
    });
    expect(clean).toEqual({ beneficiaryType: 'family' });
  });

  it('drops anything not on the suggestable list at all', () => {
    // Allow-list, not deny-list: a field nobody thought of is dropped by
    // default rather than passed through until somebody adds it below.
    const clean = stripForbidden({ categorySlug: 'health', somethingNew: 'surprise' });
    expect(clean).toEqual({ categorySlug: 'health' });
  });

  it('covers every state-changing field the schema has', () => {
    for (const field of ['visibility', 'status', 'consent_state', 'trust_state', 'is_anonymous']) {
      expect(FORBIDDEN_FIELDS).toContain(field);
    }
  });
});

/**
 * The one prohibition that could not be enforced by absence. "Improve clarity
 * while preserving meaning" and "invent outcomes" are the same operation
 * separated only by how much was added.
 */
describe('addsClaims', () => {
  const original =
    'Ich habe einer Familie beim Ausfüllen des Schulanmeldeformulars geholfen.';

  it('accepts a rewrite that only tidies', () => {
    expect(
      addsClaims(original, 'Ich habe einer Familie beim Schulanmeldeformular geholfen.'),
    ).toBe(false);
  });

  it('rejects an invented outcome', () => {
    expect(
      addsClaims(
        original,
        'Ich habe einer Familie erfolgreich beim Schulanmeldeformular geholfen.',
      ),
    ).toBe(true);
  });

  it('rejects an invented number', () => {
    // "how many people did you help" is the single most tempting thing for a
    // model to fill in, and the number goes straight into a public claim.
    expect(addsClaims(original, `${original} Insgesamt 3 Kinder.`)).toBe(true);
  });

  it('keeps a number the author already gave', () => {
    const withNumber = 'Ich habe 3 Familien geholfen.';
    expect(addsClaims(withNumber, 'Ich habe 3 Familien geholfen, mit den Formularen.')).toBe(
      false,
    );
  });

  it('rejects an invented outcome in English', () => {
    const english = 'I sat with a neighbour and we went through the form.';
    expect(addsClaims(english, 'I successfully helped a neighbour complete the form.')).toBe(
      true,
    );
  });

  it('rejects an invented outcome in French', () => {
    const french = "J'ai aidé une famille à remplir le formulaire d'inscription.";
    expect(
      addsClaims(french, "J'ai aidé une famille à obtenir l'inscription de leur enfant."),
    ).toBe(true);
  });

  it('rejects a rewrite that is substantially longer', () => {
    // Cannot say what was added, only that something was. Clarity is usually
    // shorter, so length is a cheap and honest proxy.
    const story =
      'Ich habe eine Nachbarin getroffen und wir haben uns zusammengesetzt. ' +
      'Sie hatte mehrere Formulare dabei und wusste nicht, welches zuerst. ' +
      'Wir sind sie der Reihe nach durchgegangen.';
    expect(addsClaims(story, `${story} ${'Und noch ein Satz dazu. '.repeat(8)}`)).toBe(true);
  });

  it('does not treat ordinary rephrasing of a short sentence as invention', () => {
    // 1.6× of a thirty-character sentence is four words. Applying the length
    // rule there would reject almost every honest tidy-up.
    expect(addsClaims('Ich habe 3 Familien geholfen.', 'Ich habe 3 Familien geholfen.')).toBe(
      false,
    );
  });

  it('is not fooled by case', () => {
    expect(addsClaims(original, `Erfolgreich: ${original}`)).toBe(true);
  });
});

describe('sanitise', () => {
  const input = {
    body: 'Ich habe einer Familie beim Ausfüllen des Schulanmeldeformulars geholfen.',
    categorySlugs: ['education', 'integration', 'family'],
  };

  it('keeps a valid suggestion', () => {
    const result = sanitise(
      {
        categorySlug: 'integration',
        secondaryCategorySlug: 'education',
        beneficiaryType: 'family',
        activity: 'administrative guidance',
        clarifiedStory: null,
      },
      input,
    );
    expect(result.categorySlug).toBe('integration');
    expect(result.secondaryCategorySlug).toBe('education');
    expect(result.beneficiaryType).toBe('family');
    expect(result.activity).toBe('administrative guidance');
  });

  it('drops a category that does not exist', () => {
    // A hallucinated slug reaching the form would be a select with an option
    // nobody can save.
    const result = sanitise({ categorySlug: 'refugee_crisis' }, input);
    expect(result.categorySlug).toBeNull();
  });

  it('drops a beneficiary type that does not exist', () => {
    const result = sanitise({ beneficiaryType: 'refugee' }, input);
    expect(result.beneficiaryType).toBeNull();
  });

  it('drops a secondary category identical to the primary', () => {
    const result = sanitise(
      { categorySlug: 'education', secondaryCategorySlug: 'education' },
      input,
    );
    expect(result.secondaryCategorySlug).toBeNull();
  });

  it('discards a rewrite that adds a claim', () => {
    const result = sanitise(
      { clarifiedStory: 'Ich habe einer Familie erfolgreich geholfen, 3 Kinder anzumelden.' },
      input,
    );
    expect(result.clarifiedStory).toBeNull();
  });

  it('keeps a faithful rewrite', () => {
    const result = sanitise(
      { clarifiedStory: 'Ich habe einer Familie beim Schulanmeldeformular geholfen.' },
      input,
    );
    expect(result.clarifiedStory).toBe('Ich habe einer Familie beim Schulanmeldeformular geholfen.');
  });

  it('cannot return a visibility, whatever the model says', () => {
    const result = sanitise(
      { categorySlug: 'education', visibility: 'public', status: 'published' },
      input,
    ) as unknown as Record<string, unknown>;
    expect(result.visibility).toBeUndefined();
    expect(result.status).toBeUndefined();
  });

  it('caps an over-long activity phrase', () => {
    const result = sanitise({ activity: 'x'.repeat(500) }, input);
    expect(result.activity).toHaveLength(80);
  });

  it('returns nothing rather than something for an empty response', () => {
    expect(sanitise({}, input)).toEqual({
      categorySlug: null,
      secondaryCategorySlug: null,
      beneficiaryType: null,
      activity: null,
      clarifiedStory: null,
    });
  });
});

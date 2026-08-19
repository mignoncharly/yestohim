import { describe, expect, it } from 'vitest';
import {
  MAX_INTERESTS,
  contributionModesSchema,
  formValues,
  interestsSchema,
  languagesSchema,
  onboardingHelpSchema,
  onboardingInterestsSchema,
  profileEditSchema,
  profileLocationSchema,
} from '@/lib/validation/profile';

describe('taxonomy selections', () => {
  it('accepts an empty selection', () => {
    // Every onboarding question can be skipped. A person who wants to look
    // around before answering is allowed to.
    expect(interestsSchema.parse([])).toEqual([]);
    expect(contributionModesSchema.parse([])).toEqual([]);
  });

  it('collapses duplicates instead of rejecting them', () => {
    // A double-submitted checkbox is a UI accident, not something to put an
    // error message in someone's face about.
    expect(interestsSchema.parse(['education', 'education', 'health'])).toEqual([
      'education',
      'health',
    ]);
  });

  it('rejects values outside the taxonomy', () => {
    expect(interestsSchema.safeParse(['education', 'crypto']).success).toBe(false);
    expect(contributionModesSchema.safeParse(['give_time', 'sell_things']).success).toBe(false);
  });

  it('enforces the upper bound', () => {
    const tooMany = Array.from({ length: MAX_INTERESTS + 1 }, (_, index) => `slug_${index}`);
    const result = interestsSchema.safeParse(tooMany);
    expect(result.success).toBe(false);
  });

  it('normalises language codes and drops anything that is not ISO 639-1', () => {
    expect(languagesSchema.parse([' DE ', 'fr'])).toEqual(['de', 'fr']);
    expect(languagesSchema.safeParse(['deu']).success).toBe(false);
    expect(languagesSchema.safeParse(['d1']).success).toBe(false);
  });
});

/**
 * The two directions of the same taxonomy.
 *
 * Step 1 and step 3 are structurally identical because the product refuses to
 * model needing help as a lesser variant of offering it. If these ever diverge,
 * that claim has quietly stopped being true.
 */
describe('onboarding steps 1 and 3', () => {
  it('accept the same values under different names', () => {
    const values = ['education', 'health'];
    expect(onboardingInterestsSchema.parse({ interests: values }).interests).toEqual(values);
    expect(onboardingHelpSchema.parse({ helpInterests: values }).helpInterests).toEqual(values);
  });
});

describe('location', () => {
  it('is entirely optional', () => {
    expect(
      profileLocationSchema.parse({ city: '', region: '', countryCode: '' }),
    ).toEqual({ city: null, region: null, countryCode: null });
  });

  it('normalises the country code and rejects anything else', () => {
    expect(
      profileLocationSchema.parse({ city: 'Mainz', region: '', countryCode: 'de' }),
    ).toEqual({ city: 'Mainz', region: null, countryCode: 'DE' });

    expect(
      profileLocationSchema.safeParse({ city: '', region: '', countryCode: 'DEU' }).success,
    ).toBe(false);
  });

  it('trims a city to null rather than storing whitespace', () => {
    expect(profileLocationSchema.parse({ city: '   ', region: '', countryCode: '' }).city).toBe(
      null,
    );
  });
});

describe('profileEditSchema', () => {
  const valid = {
    displayName: 'Anna Beispiel',
    mission: 'Helping neighbours get online.',
    city: 'Mainz',
    region: '',
    countryCode: 'DE',
    preferredLocale: 'de',
    visibility: 'public',
    isDiscoverable: true,
    languages: ['de', 'en'],
    interests: ['education'],
    helpInterests: ['health'],
    contributionModes: ['share_knowledge'],
  };

  it('accepts a full profile', () => {
    expect(profileEditSchema.safeParse(valid).success).toBe(true);
  });

  it('requires a display name of at least two characters', () => {
    expect(profileEditSchema.safeParse({ ...valid, displayName: 'A' }).success).toBe(false);
  });

  it('rejects a visibility level that does not exist', () => {
    expect(profileEditSchema.safeParse({ ...valid, visibility: 'everyone' }).success).toBe(false);
  });

  it('keeps discoverability separate from visibility', () => {
    // They answer different questions: who may read the profile, and whether
    // the person turns up when someone is looking.
    const parsed = profileEditSchema.parse({ ...valid, isDiscoverable: false });
    expect(parsed.visibility).toBe('public');
    expect(parsed.isDiscoverable).toBe(false);
  });
});

describe('formValues', () => {
  it('reads every entry of a checkbox group', () => {
    const form = new FormData();
    form.append('interests', 'education');
    form.append('interests', 'health');
    expect(formValues(form, 'interests')).toEqual(['education', 'health']);
  });

  it('returns an empty array for a group with nothing checked', () => {
    // This is what makes "I deselected everything" saveable. Returning
    // undefined would silently keep the previous selection.
    expect(formValues(new FormData(), 'interests')).toEqual([]);
  });

  it('ignores non-string entries', () => {
    const form = new FormData();
    form.append('interests', new Blob(['x']));
    expect(formValues(form, 'interests')).toEqual([]);
  });
});

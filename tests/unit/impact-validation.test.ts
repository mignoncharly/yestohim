import { describe, expect, it } from 'vitest';
import {
  beneficiarySchema,
  confirmationSchema,
  consentDecisionSchema,
  happenedOnSchema,
  impactSchema,
  recognitionSchema,
} from '@/lib/validation/impact';

const validImpact = {
  title: 'School registration for a newly arrived family',
  story: 'We sat down together and worked through the forms for the local school.',
  categorySlug: 'education',
  secondaryCategorySlug: '',
  communityId: '',
  happenedOn: '',
  city: 'Mainz',
  region: '',
  countryCode: 'DE',
  visibility: 'public',
  confirmationRequested: false,
};

describe('impactSchema', () => {
  it('accepts a complete story', () => {
    expect(impactSchema.safeParse(validImpact).success).toBe(true);
  });

  it('requires a community when the story is shared with one', () => {
    const result = impactSchema.safeParse({ ...validImpact, visibility: 'community' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('impact.errors.communityRequired');

    expect(
      impactSchema.safeParse({
        ...validImpact,
        visibility: 'community',
        communityId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);
  });

  it('refuses the same impact area twice', () => {
    const result = impactSchema.safeParse({
      ...validImpact,
      secondaryCategorySlug: 'education',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('impact.errors.duplicateCategory');
  });

  it('rejects a visibility level that does not exist', () => {
    expect(impactSchema.safeParse({ ...validImpact, visibility: 'everyone' }).success).toBe(false);
  });

  it('has no trust_state field at all', () => {
    // Trust state is decided by whoever confirms, through a guarded RPC. If it
    // ever becomes settable from a form, this test is where that shows up.
    const parsed = impactSchema.parse(validImpact);
    expect(parsed).not.toHaveProperty('trustState');
    expect(parsed).not.toHaveProperty('trust_state');
  });
});

describe('happenedOnSchema', () => {
  it('accepts a past date and an empty value', () => {
    expect(happenedOnSchema.parse('2026-01-15')).toBe('2026-01-15');
    expect(happenedOnSchema.parse('')).toBe(null);
  });

  it('refuses a date in the future', () => {
    const nextYear = new Date();
    nextYear.setUTCFullYear(nextYear.getUTCFullYear() + 1);
    const value = nextYear.toISOString().slice(0, 10);

    const result = happenedOnSchema.safeParse(value);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('impact.errors.dateInFuture');
  });

  it('refuses a malformed date', () => {
    expect(happenedOnSchema.safeParse('15/01/2026').success).toBe(false);
    expect(happenedOnSchema.safeParse('2026-13-40').success).toBe(false);
  });
});

/**
 * Anonymity.
 *
 * The schema mirrors the database check constraint. Both exist because this is
 * the rule that protects someone whose story involves health, immigration or
 * poverty, and one layer enforcing it is one layer that can be bypassed.
 */
describe('beneficiarySchema', () => {
  const anonymous = {
    beneficiaryType: 'family',
    isAnonymous: true,
    beneficiaryProfileId: '',
    label: '',
    peopleCount: '',
  };

  it('accepts an anonymous beneficiary carrying nothing identifying', () => {
    expect(beneficiarySchema.safeParse(anonymous).success).toBe(true);
  });

  it('refuses an anonymous beneficiary with a description', () => {
    const result = beneficiarySchema.safeParse({ ...anonymous, label: 'the Müller family' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('impact.errors.anonymousCannotBeNamed');
  });

  it('refuses an anonymous beneficiary linked to a profile', () => {
    const result = beneficiarySchema.safeParse({
      ...anonymous,
      beneficiaryProfileId: '11111111-1111-4111-8111-111111111111',
    });
    expect(result.success).toBe(false);
  });

  it('allows a description once the beneficiary is not anonymous', () => {
    expect(
      beneficiarySchema.safeParse({
        ...anonymous,
        isAnonymous: false,
        label: 'a newly arrived family',
      }).success,
    ).toBe(true);
  });

  it('treats an empty people count as unspecified rather than zero', () => {
    expect(beneficiarySchema.parse(anonymous).peopleCount).toBe(null);
    expect(beneficiarySchema.parse({ ...anonymous, peopleCount: '3' }).peopleCount).toBe(3);
  });
});

describe('recognitionSchema', () => {
  const valid = {
    recipientProfileId: '11111111-1111-4111-8111-111111111111',
    impactId: '',
    needId: '',
    message: 'Karl helped me understand the school registration process.',
    qualities: ['helpfulness', 'knowledge'],
    visibility: 'public',
  };

  it('accepts a recognition', () => {
    expect(recognitionSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts one with no qualities at all', () => {
    // The sentence is the substance. The labels are optional pointers at it.
    expect(recognitionSchema.safeParse({ ...valid, qualities: [] }).success).toBe(true);
  });

  it('has no rating field, and rejects one if it is smuggled in', () => {
    // The product rule is that reputation is a human sentence, never 4.8/5.
    const parsed = recognitionSchema.parse({ ...valid, rating: 5, score: 92 });
    expect(parsed).not.toHaveProperty('rating');
    expect(parsed).not.toHaveProperty('score');
  });

  it('rejects a quality outside the vocabulary', () => {
    expect(recognitionSchema.safeParse({ ...valid, qualities: ['punctuality'] }).success).toBe(
      false,
    );
  });

  it('requires a real sentence, not a word', () => {
    expect(recognitionSchema.safeParse({ ...valid, message: 'thanks' }).success).toBe(false);
  });

  it('collapses duplicate qualities', () => {
    expect(
      recognitionSchema.parse({ ...valid, qualities: ['kindness', 'kindness'] }).qualities,
    ).toEqual(['kindness']);
  });
});

describe('confirmationSchema', () => {
  const impactId = '11111111-1111-4111-8111-111111111111';

  it('accepts the two states a person can actually assert', () => {
    expect(
      confirmationSchema.safeParse({ impactId, state: 'beneficiary_confirmed' }).success,
    ).toBe(true);
    expect(confirmationSchema.safeParse({ impactId, state: 'community_confirmed' }).success).toBe(
      true,
    );
  });

  it('refuses self_reported, which is not something anyone confirms', () => {
    expect(confirmationSchema.safeParse({ impactId, state: 'self_reported' }).success).toBe(false);
  });

  it('refuses organization_confirmed until organizations exist', () => {
    // The database refuses it too. The strongest-sounding state must not be
    // the one nothing checks.
    expect(
      confirmationSchema.safeParse({ impactId, state: 'organization_confirmed' }).success,
    ).toBe(false);
  });
});

describe('consentDecisionSchema', () => {
  it('offers exactly two answers', () => {
    expect(consentDecisionSchema.parse('granted')).toBe('granted');
    expect(consentDecisionSchema.parse('withdrawn')).toBe('withdrawn');
    // 'pending' is a state the system sets, never a decision a person makes.
    expect(consentDecisionSchema.safeParse('pending').success).toBe(false);
  });
});

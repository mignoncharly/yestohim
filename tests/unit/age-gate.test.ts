import { describe, expect, it } from 'vitest';
import { ageNotConfirmedError, isAgeAttestationRefusal } from '@/features/safety/age';

/**
 * The age refusal, and the thing it must not swallow.
 *
 * `guard_age_attestation` raises `42501`, which is also what every Row Level
 * Security denial looks like. Matching on the code alone would turn "you may
 * not touch that row" into "please confirm your age" — a wrong, confusing and
 * slightly alarming message for somebody who has done nothing of the kind.
 *
 * These checks exist because that is the mistake this helper is one line away
 * from making, and because the original defect was the same kind of thing: a
 * refusal translated into the wrong sentence.
 */
describe('age attestation refusal', () => {
  it('recognises the trigger by code and by what it said', () => {
    expect(
      isAgeAttestationRefusal({
        code: '42501',
        message: 'confirm you meet the minimum age before publishing publicly',
      }),
    ).toBe(true);
  });

  it('does not claim an ordinary policy denial', () => {
    expect(
      isAgeAttestationRefusal({
        code: '42501',
        message: 'new row violates row-level security policy for table "impacts"',
      }),
    ).toBe(false);
  });

  it('does not claim an unrelated error that happens to mention age', () => {
    expect(isAgeAttestationRefusal({ code: '23514', message: 'minimum age' })).toBe(false);
  });

  it('treats no error as no refusal', () => {
    expect(isAgeAttestationRefusal(null)).toBe(false);
    expect(isAgeAttestationRefusal(undefined)).toBe(false);
    expect(isAgeAttestationRefusal({})).toBe(false);
  });

  /**
   * The half that made the defect user-visible: the message is a translation
   * key, and it carries somewhere to go. An error with no route out is what
   * the generic `saveFailed` already was.
   */
  it('produces a translated message with a way to resolve it', () => {
    const state = ageNotConfirmedError();

    expect(state.status).toBe('error');
    expect(state.message).toBe('safety.errors.ageNotConfirmed');
    expect(state.action).toEqual({
      href: '/settings/privacy',
      label: 'safety.age.goToSettings',
    });
  });
});

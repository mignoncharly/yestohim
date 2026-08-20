import { formErrorWithAction, type FormState } from '@/lib/forms/state';

/**
 * The age attestation, seen from the application side.
 *
 * `guard_age_attestation` refuses any public publish by an account that has
 * not confirmed the age floor, and raises `42501` to say so. Until Phase 16
 * that arrived at the person as `need.errors.saveFailed` — "we could not save
 * that" — with no explanation and nowhere to go. The refusal was correct; the
 * translation of it into a dead end was the defect.
 *
 * The match is deliberately narrow. `42501` is `insufficient_privilege`, which
 * is also what an RLS denial looks like, and mapping every one of those to
 * "confirm your age" would be worse than the generic message it replaces. So
 * the code *and* the trigger's own words have to agree before this claims to
 * know what happened.
 */

const INSUFFICIENT_PRIVILEGE = '42501';
const TRIGGER_PHRASE = 'minimum age';

interface PostgresError {
  code?: string | null;
  message?: string | null;
}

export function isAgeAttestationRefusal(error: PostgresError | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === INSUFFICIENT_PRIVILEGE &&
    (error.message ?? '').toLowerCase().includes(TRIGGER_PHRASE)
  );
}

/**
 * The message, with the one screen that resolves it.
 *
 * Onboarding asks the question now, so most people never see this. It is for
 * the accounts created before that step existed, and for anyone who chose to
 * leave it until later — which the onboarding step explicitly allows.
 */
export function ageNotConfirmedError(): FormState {
  return formErrorWithAction('safety.errors.ageNotConfirmed', {
    href: '/settings/privacy',
    label: 'safety.age.goToSettings',
  });
}

import { describe, expect, it } from 'vitest';
import { gateFor, type SessionProfile } from '@/features/auth/gate';

/**
 * Route protection as a decision about state.
 *
 * The order these are checked in is the part worth pinning down: a suspended
 * account must be stopped before onboarding, so that nobody is walked through
 * a welcome flow for an account they cannot use.
 */
function profile(overrides: Partial<SessionProfile> = {}): SessionProfile {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'anna@example.com',
    emailConfirmed: true,
    displayName: 'Anna',
    mission: null,
    avatarPath: null,
    preferredLocale: 'de',
    visibility: 'public',
    status: 'active',
    isDiscoverable: true,
    onboardingCompletedAt: '2026-08-19T10:00:00.000Z',
    ...overrides,
  };
}

describe('gateFor', () => {
  it('lets an active, onboarded person through', () => {
    expect(gateFor(profile())).toEqual({ allowed: true });
  });

  it('sends a visitor to sign in', () => {
    expect(gateFor(null)).toEqual({ allowed: false, reason: 'unauthenticated' });
  });

  it('stops a deactivated account', () => {
    expect(gateFor(profile({ status: 'deactivated' }))).toEqual({
      allowed: false,
      reason: 'deactivated',
    });
  });

  it('stops a suspended account', () => {
    expect(gateFor(profile({ status: 'suspended' }))).toEqual({
      allowed: false,
      reason: 'deactivated',
    });
  });

  it('sends an unfinished account to onboarding', () => {
    expect(gateFor(profile({ onboardingCompletedAt: null }))).toEqual({
      allowed: false,
      reason: 'onboarding',
    });
  });

  it('checks the account state before onboarding', () => {
    const both = profile({ status: 'suspended', onboardingCompletedAt: null });
    expect(gateFor(both)).toEqual({ allowed: false, reason: 'deactivated' });
  });

  it('can skip the onboarding requirement for the onboarding flow itself', () => {
    expect(gateFor(profile({ onboardingCompletedAt: null }), { requireOnboarding: false })).toEqual(
      { allowed: true },
    );
  });

  it('still refuses a suspended account when onboarding is not required', () => {
    expect(
      gateFor(profile({ status: 'suspended' }), { requireOnboarding: false }),
    ).toEqual({ allowed: false, reason: 'deactivated' });
  });
});

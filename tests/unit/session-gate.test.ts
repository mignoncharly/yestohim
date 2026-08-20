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

describe('gateFor during the closed beta', () => {
  it('lets an invited person through', () => {
    expect(gateFor(profile(), { betaAccess: true })).toEqual({ allowed: true });
  });

  it('sends an uninvited person to the waiting list', () => {
    expect(gateFor(profile(), { betaAccess: false })).toEqual({
      allowed: false,
      reason: 'waiting_list',
    });
  });

  it('checks the waiting list before onboarding', () => {
    // The order is the whole point: asking somebody for their interests, their
    // city and their languages and only then telling them they are not
    // admitted would be taking something and giving nothing back.
    const both = profile({ onboardingCompletedAt: null });
    expect(gateFor(both, { betaAccess: false })).toEqual({
      allowed: false,
      reason: 'waiting_list',
    });
  });

  it('still checks the account state first', () => {
    expect(
      gateFor(profile({ status: 'suspended' }), { betaAccess: false }),
    ).toEqual({ allowed: false, reason: 'deactivated' });
  });

  it('does not gate a visitor, who has no account to admit', () => {
    expect(gateFor(null, { betaAccess: false })).toEqual({
      allowed: false,
      reason: 'unauthenticated',
    });
  });

  it('defaults to open, so an unrelated caller cannot lock people out', () => {
    expect(gateFor(profile())).toEqual({ allowed: true });
  });
});

import type { EntityStatus, Locale, VisibilityLevel } from '@/lib/validation/enums';

/**
 * The signed-in person, as the application thinks of them.
 *
 * Auth identity and profile are read together because almost nothing in this
 * product cares about one without the other: an authenticated user with no
 * usable profile is a state the UI would have to handle everywhere.
 */
export interface SessionProfile {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  displayName: string | null;
  mission: string | null;
  avatarPath: string | null;
  preferredLocale: Locale;
  visibility: VisibilityLevel;
  status: EntityStatus;
  isDiscoverable: boolean;
  onboardingCompletedAt: string | null;
}

export type SessionGate =
  | { allowed: true }
  | { allowed: false; reason: 'unauthenticated' | 'deactivated' | 'waiting_list' | 'onboarding' };

/**
 * Where a signed-in person belongs right now.
 *
 * Route protection is a decision about state, not a list of paths, so it lives
 * in one function that every guard consults. The order matters: a deactivated
 * account is handled before onboarding, because someone whose account is
 * suspended must not be walked through a welcome flow. For the same reason the
 * closed beta is checked before onboarding and not after — asking somebody for
 * their interests, their city and their languages and *then* telling them they
 * are not admitted would be taking something for nothing.
 *
 * Kept in its own module, free of `server-only`, so the rule can be tested
 * without a database, a request or a running server. The module that reads the
 * session is the one that needs the server; deciding what the session means
 * does not.
 */
export function gateFor(
  profile: SessionProfile | null,
  {
    requireOnboarding = true,
    betaAccess = true,
  }: { requireOnboarding?: boolean; betaAccess?: boolean } = {},
): SessionGate {
  if (!profile) return { allowed: false, reason: 'unauthenticated' };
  if (profile.status !== 'active') return { allowed: false, reason: 'deactivated' };
  if (!betaAccess) return { allowed: false, reason: 'waiting_list' };
  if (requireOnboarding && !profile.onboardingCompletedAt) {
    return { allowed: false, reason: 'onboarding' };
  }
  return { allowed: true };
}

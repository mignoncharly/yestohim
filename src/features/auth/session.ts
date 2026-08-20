import 'server-only';

import { cache } from 'react';
import { hasBetaAccess } from '@/lib/access';
import { isSupabaseConfigured } from '@/lib/env';
import { redirectTo } from '@/lib/i18n/redirect';
import { createClient } from '@/lib/supabase/server';
import { gateFor, type SessionProfile } from './gate';

export { gateFor } from './gate';
export type { SessionGate, SessionProfile } from './gate';

/**
 * Deduplicated per request.
 *
 * A layout, a page and three components can all ask who is signed in without
 * three round trips to the auth server — `cache()` collapses them for the
 * duration of one render.
 */
export const getSessionProfile = cache(async (): Promise<SessionProfile | null> => {
  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();

  // getUser(), never getSession(): the session is read from a cookie the
  // client controls, the user is verified against the auth server.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select(
      'display_name, mission, avatar_path, preferred_locale, visibility, status, is_discoverable, onboarding_completed_at',
    )
    .eq('id', user.id)
    .maybeSingle();

  // The profile is created by a database trigger on sign-up. If it is missing
  // the account is in a broken state, and treating that as "signed out" is
  // safer than inventing defaults and writing them somewhere.
  if (!profile) return null;

  return {
    id: user.id,
    email: user.email ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    displayName: profile.display_name,
    mission: profile.mission,
    avatarPath: profile.avatar_path,
    preferredLocale: profile.preferred_locale,
    visibility: profile.visibility,
    status: profile.status,
    isDiscoverable: profile.is_discoverable,
    onboardingCompletedAt: profile.onboarding_completed_at,
  };
});

/**
 * Guard for a page that requires a signed-in, active, onboarded person.
 *
 * This is a convenience for rendering, not the security boundary — RLS is.
 * Every query underneath it would return nothing for the wrong user anyway;
 * this just means they see a sign-in page instead of an empty one.
 */
export async function requireProfile(
  locale: string,
  { requireOnboarding = true, next }: { requireOnboarding?: boolean; next?: string } = {},
): Promise<SessionProfile> {
  const profile = await getSessionProfile();

  // Only asked once there is somebody to ask about: an unauthenticated visitor
  // does not need a database round trip to be sent to the sign-in page.
  const betaAccess = profile ? await hasBetaAccess() : true;
  const gate = gateFor(profile, { requireOnboarding, betaAccess });

  if (gate.allowed) return profile as SessionProfile;

  // Each of these throws, so the last line is the `unauthenticated` case
  // rather than a fallthrough. Written as ifs instead of a switch precisely
  // because there is nothing to break out of.
  if (gate.reason === 'deactivated') redirectTo(locale, '/account-deactivated');
  if (gate.reason === 'waiting_list') redirectTo(locale, '/waiting-list');
  if (gate.reason === 'onboarding') redirectTo(locale, '/onboarding');
  redirectTo(locale, '/sign-in', next ? { next } : undefined);
}

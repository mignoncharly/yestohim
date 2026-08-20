'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { recordAuditEvent } from '@/lib/audit';
import { uploadUserAsset } from '@/lib/storage';
import {
  formError,
  formSuccess,
  fromZodError,
  type FormState,
} from '@/lib/forms/state';
import { localeParamSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';
import {
  contributionModesSchema,
  formValues,
  helpInterestsSchema,
  interestsSchema,
  onboardingIdentitySchema,
  profileEditSchema,
} from '@/lib/validation/profile';

/**
 * Profile and onboarding writes.
 *
 * Two things are true of every action here:
 *
 *  - the person being written is always `auth.uid()`. No action takes a
 *    profile id, so there is no parameter to tamper with — the closest thing
 *    to a profile id in this file is the one the database derives itself.
 *  - each onboarding step saves on its own. Someone who closes the tab halfway
 *    through comes back to what they had, which matters most on a phone and
 *    for the people least likely to have an uninterrupted ten minutes.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

const NOT_CONFIGURED = formError('auth.errors.notConfigured');
const NOT_SIGNED_IN = formError('auth.errors.notAuthenticated');

/** Every onboarding step ends by moving to the next one. */
function goToStep(locale: Locale, step: string): never {
  redirect(`${getPathname({ href: '/onboarding', locale })}?step=${step}`);
}

export async function saveInterestsAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = interestsSchema.safeParse(formValues(form, 'interests'));
  if (!parsed.success) return fromZodError(parsed.error, 'profile.errors.saveFailed');

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_profile_interests', { p_slugs: parsed.data });
  if (error) return formError('profile.errors.saveFailed');

  goToStep(locale, 'contribute');
}

export async function saveContributionModesAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = contributionModesSchema.safeParse(formValues(form, 'contributionModes'));
  if (!parsed.success) return fromZodError(parsed.error, 'profile.errors.saveFailed');

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_profile_contribution_modes', {
    p_modes: parsed.data,
  });
  if (error) return formError('profile.errors.saveFailed');

  goToStep(locale, 'help');
}

export async function saveHelpInterestsAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = helpInterestsSchema.safeParse(formValues(form, 'helpInterests'));
  if (!parsed.success) return fromZodError(parsed.error, 'profile.errors.saveFailed');

  const supabase = await createClient();
  const { error } = await supabase.rpc('set_profile_help_interests', { p_slugs: parsed.data });
  if (error) return formError('profile.errors.saveFailed');

  goToStep(locale, 'about');
}

/**
 * Step 4 — who you are. Saves the identity fields and moves on.
 *
 * This used to be the last step and the thing that marked onboarding finished.
 * It is now followed by the age question, because the alternative — asking
 * nowhere and refusing at publish time — is what Phase 16 found: a brand-new
 * account could not put a single thing in public, and the refusal arrived as
 * "we could not save that".
 */
export async function completeOnboardingAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = onboardingIdentitySchema.safeParse({
    displayName: form.get('displayName'),
    mission: form.get('mission') ?? '',
    city: form.get('city') ?? '',
    region: form.get('region') ?? '',
    countryCode: form.get('countryCode') ?? '',
    languages: formValues(form, 'languages'),
  });

  if (!parsed.success) return fromZodError(parsed.error, 'profile.errors.saveFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: parsed.data.displayName,
      mission: parsed.data.mission,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      preferred_locale: locale,
    })
    .eq('id', user.id);

  if (error) return formError('profile.errors.saveFailed');

  const { error: languageError } = await supabase.rpc('set_profile_languages', {
    p_codes: parsed.data.languages,
  });
  if (languageError) return formError('profile.errors.saveFailed');

  goToStep(locale, 'age');
}

/**
 * Step 5 — the age floor, and the end of onboarding.
 *
 * Two things happen here and only one of them is conditional. Onboarding is
 * always marked finished: it is an invitation, not an exam, and somebody who
 * would rather not answer this yet is still a member. The attestation is
 * written only if they ticked the box, and until they do, the database refuses
 * to let anything of theirs go public — which is the behaviour the age floor
 * is actually for.
 *
 * What is deliberately not collected is a date of birth. The product needs to
 * know the answer, not the identifier.
 */
export async function finishOnboardingAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const confirmed = form.get('ageConfirmed') === 'on';

  const { error } = await supabase
    .from('profiles')
    .update({
      onboarding_completed_at: new Date().toISOString(),
      ...(confirmed ? { age_confirmed_at: new Date().toISOString() } : {}),
    })
    .eq('id', user.id);

  if (error) return formError('profile.errors.saveFailed');

  redirect(getPathname({ href: '/', locale }));
}

/**
 * The profile edit form.
 *
 * Visibility is the one field worth calling out: changing it changes who can
 * see this person and everything attached to them, so it is written through
 * the same policy-guarded update as the rest and recorded in the audit trail.
 */
export async function updateProfileAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const parsed = profileEditSchema.safeParse({
    displayName: form.get('displayName'),
    mission: form.get('mission') ?? '',
    city: form.get('city') ?? '',
    region: form.get('region') ?? '',
    countryCode: form.get('countryCode') ?? '',
    preferredLocale: form.get('preferredLocale'),
    visibility: form.get('visibility'),
    isDiscoverable: form.get('isDiscoverable') === 'on',
    languages: formValues(form, 'languages'),
    interests: formValues(form, 'interests'),
    helpInterests: formValues(form, 'helpInterests'),
    contributionModes: formValues(form, 'contributionModes'),
  });

  if (!parsed.success) return fromZodError(parsed.error, 'profile.errors.saveFailed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { data: before } = await supabase
    .from('profiles')
    .select('visibility')
    .eq('id', user.id)
    .maybeSingle();

  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: parsed.data.displayName,
      mission: parsed.data.mission,
      city: parsed.data.city,
      region: parsed.data.region,
      country_code: parsed.data.countryCode,
      preferred_locale: parsed.data.preferredLocale,
      visibility: parsed.data.visibility,
      is_discoverable: parsed.data.isDiscoverable,
    })
    .eq('id', user.id);

  if (error) return formError('profile.errors.saveFailed');

  const results = await Promise.all([
    supabase.rpc('set_profile_interests', { p_slugs: parsed.data.interests }),
    supabase.rpc('set_profile_help_interests', { p_slugs: parsed.data.helpInterests }),
    supabase.rpc('set_profile_contribution_modes', { p_modes: parsed.data.contributionModes }),
    supabase.rpc('set_profile_languages', { p_codes: parsed.data.languages }),
  ]);

  if (results.some((result) => result.error)) {
    return formError('profile.errors.saveFailed');
  }

  if (before && before.visibility !== parsed.data.visibility) {
    await recordAuditEvent(
      {
        eventType: 'profile.visibility_changed',
        entityType: 'profile',
        entityId: user.id,
        fromState: before.visibility,
        toState: parsed.data.visibility,
      },
      user.id,
    );
  }

  revalidatePath(getPathname({ href: '/profile', locale }));
  return formSuccess('profile.edit.saved');
}

/**
 * Avatar upload.
 *
 * The file goes through `uploadUserAsset`, which validates the MIME type
 * against an allowlist, enforces the size limit and chooses the storage path
 * itself. The client never names the object, so it cannot overwrite or probe
 * anyone else's.
 */
export async function updateAvatarAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const locale = localeFrom(form);

  const file = form.get('avatar');
  if (!(file instanceof File)) return formError('upload.errors.missingFile');

  const result = await uploadUserAsset('avatars', file);
  if (!result.ok) return formError(result.error);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NOT_SIGNED_IN;

  const { data: previous } = await supabase
    .from('profiles')
    .select('avatar_path')
    .eq('id', user.id)
    .maybeSingle();

  const { error } = await supabase
    .from('profiles')
    .update({ avatar_path: result.path })
    .eq('id', user.id);

  if (error) return formError('profile.errors.saveFailed');

  // Best effort: an orphaned old avatar costs a few kilobytes, a failed
  // cleanup must not cost the person their new picture.
  if (previous?.avatar_path && previous.avatar_path !== result.path) {
    await supabase.storage.from('avatars').remove([previous.avatar_path]);
  }

  revalidatePath(getPathname({ href: '/profile', locale }));
  return formSuccess('profile.edit.avatarSaved');
}

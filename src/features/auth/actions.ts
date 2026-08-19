'use server';

import { redirect } from 'next/navigation';
import { absoluteUrl, isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import {
  fromZodError,
  formError,
  formSuccess,
  type FormState,
} from '@/lib/forms/state';
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  safeRedirectPath,
  signInSchema,
  signUpSchema,
} from '@/lib/validation/auth';
import { localeParamSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';

/**
 * Authentication server actions.
 *
 * Two rules run through all of them:
 *
 *  1. **No account enumeration.** Sign-in, password reset and sign-up all
 *     answer the same way whether or not the address exists. Anything else
 *     turns the login form into a "does this person have an account here"
 *     oracle — and on a platform where having an account can mean someone
 *     asked for help with immigration or health, that is a real disclosure,
 *     not a theoretical one.
 *  2. **Supabase errors are never shown raw.** They are mapped to translation
 *     keys, so nothing leaks provider internals and everything is readable in
 *     the person's own language.
 */

/** Reads and validates the locale a form was submitted from. */
function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

/**
 * Builds an absolute URL for an email link or an OAuth return.
 *
 * `next` is an unprefixed application path (`/onboarding`), never a full URL
 * and never locale-prefixed. The callback route adds the language, so there is
 * exactly one place that decides what a destination means and no way for the
 * two ends to disagree about whether the prefix is already there.
 */
function callbackUrl(locale: Locale, next: string): string {
  const path = getPathname({ href: '/auth/callback', locale });
  return absoluteUrl(`${path}?next=${encodeURIComponent(next)}`);
}

function localePath(locale: Locale, href: string): string {
  return getPathname({ href, locale });
}

const NOT_CONFIGURED = formError('auth.errors.notConfigured');

export async function signInAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const locale = localeFrom(form);
  const parsed = signInSchema.safeParse({
    email: form.get('email'),
    password: form.get('password'),
  });

  if (!parsed.success) {
    return fromZodError(parsed.error, 'auth.errors.invalidCredentials');
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    // One message for wrong password, unknown address and unconfirmed email.
    // Distinguishing them is the enumeration oracle described above.
    return formError('auth.errors.invalidCredentials');
  }

  redirect(localePath(locale, safeRedirectPath(form.get('next'), '/')));
}

export async function signUpAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const locale = localeFrom(form);
  const parsed = signUpSchema.safeParse({
    email: form.get('email'),
    password: form.get('password'),
    displayName: form.get('displayName'),
    locale,
    acceptedTerms: form.get('acceptedTerms') === 'on',
  });

  if (!parsed.success) {
    return fromZodError(parsed.error, 'auth.errors.signUpFailed');
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      // Consumed by the handle_new_user() trigger, which creates the profile
      // row. The display name never reaches the profile from the client.
      data: {
        display_name: parsed.data.displayName,
        preferred_locale: parsed.data.locale,
      },
      emailRedirectTo: callbackUrl(locale, '/onboarding'),
    },
  });

  if (error) {
    // Supabase already answers identically for an address that is taken, so
    // reaching here means a genuine failure (rate limit, weak password policy,
    // provider outage) rather than "this person exists".
    return formError('auth.errors.signUpFailed');
  }

  // Identical response whether the address was new or already registered.
  return formSuccess('auth.signUp.checkEmail');
}

export async function signInWithGoogleAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const locale = localeFrom(form);
  const next = safeRedirectPath(form.get('next'), '/');

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callbackUrl(locale, next),
      queryParams: {
        // Ask for a refresh token so the session survives a closed tab, and
        // let someone pick a different account than the one Google remembers.
        access_type: 'offline',
        prompt: 'consent select_account',
      },
    },
  });

  if (error || !data.url) {
    redirect(`${localePath(locale, '/sign-in')}?error=oauth`);
  }

  redirect(data.url);
}

export async function signOutAction(form: FormData): Promise<void> {
  const locale = localeFrom(form);

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  redirect(localePath(locale, '/sign-in'));
}

export async function forgotPasswordAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const locale = localeFrom(form);
  const parsed = forgotPasswordSchema.safeParse({ email: form.get('email') });

  if (!parsed.success) {
    return fromZodError(parsed.error, 'auth.errors.email');
  }

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: callbackUrl(locale, '/reset-password'),
  });

  // Deliberately ignores the result. "If that address has an account, we sent
  // a link" is the only honest answer that does not confirm membership.
  return formSuccess('auth.forgotPassword.checkEmail');
}

export async function resetPasswordAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;

  const locale = localeFrom(form);
  const parsed = resetPasswordSchema.safeParse({
    password: form.get('password'),
    confirmPassword: form.get('confirmPassword'),
  });

  if (!parsed.success) {
    return fromZodError(parsed.error, 'auth.errors.resetFailed');
  }

  const supabase = await createClient();

  // The recovery link has already been exchanged for a session by the callback
  // route, so this runs as the account owner. Without that session Supabase
  // rejects the update, which is the correct outcome for a stale link.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return formError('auth.errors.resetLinkExpired');
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    return formError('auth.errors.resetFailed');
  }

  redirect(localePath(locale, '/'));
}

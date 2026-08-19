/**
 * Authentication input schemas.
 *
 * Every one of these is parsed on the server before it reaches Supabase, even
 * when the same schema already ran in the browser. The browser copy exists to
 * give someone a useful message before a round trip; it is not a check.
 *
 * Error messages are translation keys, never sentences. The server returns a
 * key and the client renders it in the person's own language — an auth error
 * shown in English to someone signing up in French is exactly the kind of
 * detail that makes a product feel like it was not built for them.
 */

import { z } from 'zod';
import { LOCALES } from './enums';
import { displayNameSchema } from './common';

/**
 * Password rules.
 *
 * Length is the requirement that actually correlates with strength, so it is
 * the one enforced. No forced symbol/digit/mixed-case composition: those rules
 * push people towards `Password1!` and a password manager entry they cannot
 * type on a phone. The maximum exists only to bound the bcrypt input.
 */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 72;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'auth.errors.email' }))
  .pipe(z.string().max(254));

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, { message: 'auth.errors.passwordTooShort' })
  .max(MAX_PASSWORD_LENGTH, { message: 'auth.errors.passwordTooLong' });

export const signInSchema = z.object({
  email: emailSchema,
  // Deliberately NOT `passwordSchema`: an existing password that predates a
  // rule change must still be able to sign in, and telling an attacker "that
  // password is too short for this account" is a disclosure.
  password: z.string().min(1, { message: 'auth.errors.passwordRequired' }),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  /** Seeds `profiles.preferred_locale` through the new-user trigger. */
  locale: z.enum(LOCALES),
  /**
   * Explicit, unticked-by-default consent. Recorded as a boolean the person
   * had to set, which is what makes it consent rather than an assumption.
   */
  acceptedTerms: z.literal(true, { message: 'auth.errors.termsRequired' }),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: 'auth.errors.passwordMismatch',
    path: ['confirmPassword'],
  });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Post-sign-in destination.
 *
 * Only same-origin absolute paths are accepted. A `next` parameter is
 * attacker-controlled — it arrives in a URL someone can be sent — so anything
 * that could leave the site (`//evil.example`, `https://…`, a backslash that
 * some browsers normalise to a slash) is discarded rather than sanitised.
 */
export const redirectPathSchema = z
  .string()
  .refine(
    (value) =>
      value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\'),
    { message: 'auth.errors.invalidRedirect' },
  );

export function safeRedirectPath(value: unknown, fallback: string): string {
  const parsed = redirectPathSchema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

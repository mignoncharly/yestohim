import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { safeRedirectPath } from '@/lib/validation/auth';

/**
 * The one place a Supabase auth redirect lands.
 *
 * Three different journeys arrive here and all of them end with a session
 * cookie set on the response: Google sign-in, email confirmation, and a
 * password-recovery link. Handling them together is deliberate — the exchange
 * has to happen in a Route Handler, because a Server Component cannot set the
 * cookie the exchange produces.
 *
 * It lives under `[locale]` so that the link in someone's inbox brings them
 * back to the language they signed up in — and so that this route, which
 * already knows the language, is the single place that turns the unprefixed
 * `next` path into a real destination.
 *
 * Both shapes are supported: `?code=` (the PKCE flow, used by OAuth and by the
 * default Supabase email templates) and `?token_hash=&type=` (used when the
 * templates are customised to skip Supabase's own verify endpoint). Which one
 * arrives depends on project configuration, so neither can be assumed.
 */

const OTP_TYPES: readonly EmailOtpType[] = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
];

function isOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (OTP_TYPES as readonly string[]).includes(value);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  const url = new URL(request.url);

  // `next` arrives unprefixed (`/onboarding`); the language is added here.
  const next = new URL(
    `/${locale}${safeRedirectPath(url.searchParams.get('next'), '/')}`,
    url.origin,
  );
  const failure = new URL(`/${locale}/sign-in?error=callback`, url.origin);

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(failure);
  }

  // The provider reports its own failures in the query string — a denied
  // Google consent screen arrives here as an error, not as a code.
  if (url.searchParams.get('error')) {
    return NextResponse.redirect(failure);
  }

  const supabase = await createClient();

  const code = url.searchParams.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return NextResponse.redirect(error ? failure : next);
  }

  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  if (tokenHash && isOtpType(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    return NextResponse.redirect(error ? failure : next);
  }

  return NextResponse.redirect(failure);
}

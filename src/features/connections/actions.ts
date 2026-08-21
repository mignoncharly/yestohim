'use server';

import { revalidatePath } from 'next/cache';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, type FormState } from '@/lib/forms/state';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';

/**
 * Acknowledging somebody, and taking it back.
 *
 * Both actions are deliberately thin. Whether the caller *may* acknowledge is
 * decided by the insert policy, which calls `may_acknowledge_connection()` —
 * so there is no eligibility check here to forget, and no way for a second
 * entry point to skip one. This layer parses an id and reports what the
 * database said.
 *
 * There is no "request a connection" action, because there is nothing to
 * request: eligibility comes from a completed interaction, and somebody who
 * does not have one has no control on screen and no endpoint to call.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

export async function acknowledgeConnectionAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const profileId = uuidSchema.safeParse(form.get('profileId'));
  if (!profileId.success) return formError('connections.errors.failed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return formError('auth.errors.notAuthenticated');

  const { error } = await supabase
    .from('connection_acknowledgements')
    .insert({ from_profile_id: user.id, to_profile_id: profileId.data });

  if (error) {
    // `42501` is the policy refusing: the two have no completed interaction,
    // or one has blocked the other since the page was rendered. Either way the
    // honest message is that this is not something they can do, not that
    // something went wrong.
    return formError(
      error.code === '42501' ? 'connections.errors.notEligible' : 'connections.errors.failed',
    );
  }

  revalidatePath(getPathname({ href: `/people/${profileId.data}`, locale }));
  revalidatePath(getPathname({ href: '/profile', locale }));

  return formSuccess('connections.acknowledged');
}

/**
 * Withdrawing.
 *
 * Ends the connection at once and leaves the other person's acknowledgement
 * where it is — it was theirs to make and is not the withdrawer's to unmake.
 * If they later acknowledge again, the connection resumes without asking the
 * other person a second time.
 */
export async function withdrawConnectionAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const profileId = uuidSchema.safeParse(form.get('profileId'));
  if (!profileId.success) return formError('connections.errors.failed');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return formError('auth.errors.notAuthenticated');

  const { error } = await supabase
    .from('connection_acknowledgements')
    .delete()
    .eq('from_profile_id', user.id)
    .eq('to_profile_id', profileId.data);

  if (error) return formError('connections.errors.failed');

  revalidatePath(getPathname({ href: `/people/${profileId.data}`, locale }));
  revalidatePath(getPathname({ href: '/profile', locale }));

  return formSuccess('connections.withdrawn');
}

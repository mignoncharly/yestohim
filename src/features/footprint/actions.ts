'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, type FormState } from '@/lib/forms/state';
import { localeParamSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';

/**
 * Publishing and withdrawing a year.
 *
 * Both directions matter equally. A share link that cannot be taken back is
 * not a share, it is a publication — so revoking is a first-class action here
 * and takes effect on the next request rather than on a cache expiry.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

const yearSchema = z.coerce.number().int().min(2020).max(2100);

export async function shareYearAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');

  const locale = localeFrom(form);
  const year = yearSchema.safeParse(form.get('year'));
  if (!year.success) return formError('year.errors.shareFailed');

  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return formError('auth.errors.notConfigured');

  // Upsert rather than insert: re-sharing a year that was withdrawn should
  // work, and it should mint a fresh token rather than resurrect the old one.
  // A link somebody once withdrew must stay dead.
  const { error } = await supabase
    .from('year_shares')
    .upsert(
      {
        profile_id: user.user.id,
        year: year.data,
        token: crypto.randomUUID().replace(/-/g, ''),
        revoked_at: null,
      },
      { onConflict: 'profile_id,year' },
    );

  if (error) return formError('year.errors.shareFailed');

  revalidatePath(getPathname({ href: '/year', locale }));
  return formSuccess('year.share.active');
}

export async function revokeYearAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');

  const locale = localeFrom(form);
  const year = yearSchema.safeParse(form.get('year'));
  if (!year.success) return formError('year.errors.shareFailed');

  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return formError('auth.errors.notConfigured');

  const { error } = await supabase
    .from('year_shares')
    .update({ revoked_at: new Date().toISOString() })
    .eq('profile_id', user.user.id)
    .eq('year', year.data);

  if (error) return formError('year.errors.shareFailed');

  revalidatePath(getPathname({ href: '/year', locale }));
  return formSuccess('year.share.revoked');
}

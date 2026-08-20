'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, type FormState } from '@/lib/forms/state';
import { localeParamSchema, uuidSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';

/**
 * Saying no, and turning the whole thing off.
 *
 * Both of the roadmap's controls — "provide dismiss/not-interested controls"
 * and "matching can be disabled" — are here, and neither notifies anybody. A
 * requester is never told that somebody was shown their request and passed;
 * being quietly passed over is bad enough without a receipt.
 */

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

export async function dismissMatchAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const locale = localeFrom(form);
  const needId = uuidSchema.safeParse(form.get('needId'));
  if (!needId.success) return;

  const supabase = await createClient();
  await supabase.rpc('dismiss_need_match', { p_need_id: needId.data });

  revalidatePath(getPathname({ href: '/needs', locale }));
  revalidatePath(getPathname({ href: '/', locale }));
}

const preferenceSchema = z.object({ enabled: z.boolean() });

export async function setMatchingEnabledAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');

  const locale = localeFrom(form);
  const parsed = preferenceSchema.safeParse({ enabled: form.get('enabled') === 'on' });
  if (!parsed.success) return formError('matching.errors.saveFailed');

  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return formError('auth.errors.notConfigured');

  const { error } = await supabase
    .from('profiles')
    .update({ matching_enabled: parsed.data.enabled })
    .eq('id', user.user.id);

  if (error) return formError('matching.errors.saveFailed');

  revalidatePath(getPathname({ href: '/settings/privacy', locale }));
  revalidatePath(getPathname({ href: '/needs', locale }));
  return formSuccess('matching.settings.saved');
}

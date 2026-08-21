'use server';

import { revalidatePath } from 'next/cache';
import { isSupabaseConfigured } from '@/lib/env';
import { getPathname } from '@/lib/i18n/navigation';
import { routing } from '@/lib/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { formError, formSuccess, type FormState } from '@/lib/forms/state';
import { localeParamSchema } from '@/lib/validation/common';
import type { Locale } from '@/lib/validation/enums';
import {
  DEFAULT_EMAIL_FREQUENCY,
  NOTIFICATION_TYPES,
  OFFERED_CHANNELS,
  notificationTypeSchema,
} from '@/lib/validation/notification';
import { emailFrequencySchema } from '@/lib/validation/enums';

function localeFrom(form: FormData): Locale {
  const parsed = localeParamSchema.safeParse(form.get('locale'));
  return parsed.success ? parsed.data : routing.defaultLocale;
}

export async function markAllReadAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const supabase = await createClient();
  await supabase.rpc('mark_notifications_read');

  revalidatePath(getPathname({ href: '/notifications', locale }));
}

export async function dismissNotificationAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const locale = localeFrom(form);

  const id = form.get('notificationId');
  if (typeof id !== 'string') return;

  const supabase = await createClient();
  await supabase.from('notifications').delete().eq('id', id);

  revalidatePath(getPathname({ href: '/notifications', locale }));
}

/**
 * Saving preferences.
 *
 * The whole grid is written at once, and an unchecked box is a real "no"
 * rather than an absent field — the same reason `formValues` returns an empty
 * array rather than undefined. Anything else means a person cannot turn
 * something off.
 *
 * Rows are upserted for every type, so the stored state always says exactly
 * what the person chose rather than relying on defaults to fill the gaps.
 */
export async function savePreferencesAction(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured()) return formError('auth.errors.notConfigured');
  const locale = localeFrom(form);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return formError('auth.errors.notAuthenticated');

  // One rate for the whole grid rather than one per type. A person who wants
  // a daily digest wants a daily digest; asking them to set it six times is
  // the kind of granularity that reads as thoroughness and lands as work.
  const frequency = emailFrequencySchema.safeParse(form.get('emailFrequency'));

  const rows = NOTIFICATION_TYPES.filter(
    (type) => notificationTypeSchema.safeParse(type).success,
  ).map((type) => {
    const enabled = Object.fromEntries(
      OFFERED_CHANNELS.map((channel) => [channel, form.get(`${type}:${channel}`) === 'on']),
    );

    return {
      profile_id: user.id,
      notification_type: type,
      in_app: enabled.in_app ?? false,
      email: enabled.email ?? false,
      // Not offered, so not chosen — writing the column's own default rather
      // than reading a field the form does not render. When push ships it
      // joins `OFFERED_CHANNELS` and this line goes away with the special case.
      push: false,
      email_frequency: frequency.success ? frequency.data : DEFAULT_EMAIL_FREQUENCY,
    };
  });

  const { error } = await supabase
    .from('notification_preferences')
    .upsert(rows, { onConflict: 'profile_id,notification_type' });

  if (error) return formError('notifications.errors.saveFailed');

  revalidatePath(getPathname({ href: '/notifications/preferences', locale }));
  return formSuccess('notifications.preferences.saved');
}

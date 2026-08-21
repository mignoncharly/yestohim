import 'server-only';

import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { decodeStringCursor, emptyPage, encodeCursor, toPage, type Page } from '@/lib/pagination';
import type { EntityType } from '@/lib/validation/enums';
import {
  CHANNEL_DEFAULTS,
  DEFAULT_EMAIL_FREQUENCY,
  NOTIFICATION_TYPES,
  type NotificationType,
} from '@/lib/validation/notification';
import type { EmailFrequency } from '@/lib/validation/enums';

export interface NotificationView {
  id: string;
  type: NotificationType;
  entityType: EntityType | null;
  entityId: string | null;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface PreferenceRow {
  notificationType: NotificationType;
  inApp: boolean;
  email: boolean;
  push: boolean;
  /** How often the email channel actually sends, when it is on. */
  emailFrequency: EmailFrequency;
}

/**
 * The notification centre.
 *
 * Reads only the caller's own rows, which the policy already guarantees. What
 * comes back carries ids and counters — the words a person reads are composed
 * from the type, in their own language, on their own screen.
 */
/**
 * One page of the notification list.
 *
 * Cursored on `created_at`, which is also the sort. Fifty was the old ceiling
 * and past it a person's own history simply stopped — the one list in the
 * product where that is least defensible, because it is entirely about them.
 */
export async function listNotificationsPage({
  limit = 25,
  cursor,
}: { limit?: number; cursor?: string | null } = {}): Promise<Page<NotificationView>> {
  if (!isSupabaseConfigured()) return emptyPage();

  const supabase = await createClient();
  let query = supabase
    .from('notifications')
    .select('id, type, entity_type, entity_id, payload, read_at, created_at');

  const after = decodeStringCursor(cursor);
  if (after) query = query.lt('created_at', after);

  const { data } = await query.order('created_at', { ascending: false }).limit(limit + 1);

  const rows = (data ?? []).map((row) => ({
    id: row.id,
    type: row.type as NotificationType,
    entityType: row.entity_type,
    entityId: row.entity_id,
    payload: (row.payload as Record<string, unknown>) ?? {},
    readAt: row.read_at,
    createdAt: row.created_at,
  }));

  return toPage(rows, limit, (item) => encodeCursor([item.createdAt]));
}

export async function countUnread(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;

  const supabase = await createClient();
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);

  return count ?? 0;
}

/**
 * Preferences for every type, with the defaults filled in.
 *
 * A missing row means the defaults rather than "off", so the screen shows what
 * is actually happening rather than an empty grid that implies silence.
 */
export async function getPreferences(profileId: string): Promise<PreferenceRow[]> {
  const defaults = NOTIFICATION_TYPES.map((type) => ({
    notificationType: type,
    inApp: CHANNEL_DEFAULTS.in_app,
    email: CHANNEL_DEFAULTS.email,
    push: CHANNEL_DEFAULTS.push,
    emailFrequency: DEFAULT_EMAIL_FREQUENCY,
  }));

  if (!isSupabaseConfigured()) return defaults;

  const supabase = await createClient();
  const { data } = await supabase
    .from('notification_preferences')
    .select('notification_type, in_app, email, push, email_frequency')
    .eq('profile_id', profileId);

  const stored = new Map((data ?? []).map((row) => [row.notification_type, row]));

  return defaults.map((row) => {
    const saved = stored.get(row.notificationType);
    return saved
      ? {
          notificationType: row.notificationType,
          inApp: saved.in_app,
          email: saved.email,
          push: saved.push,
          emailFrequency: saved.email_frequency,
        }
      : row;
  });
}

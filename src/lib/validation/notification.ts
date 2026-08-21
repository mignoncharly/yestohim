import { z } from 'zod';

import { emailFrequencySchema, type EmailFrequency } from './enums';

/**
 * Notification types and channels.
 *
 * Mirrors the triggers in `supabase/migrations/*_notifications.sql`. The list
 * lives here so the preferences screen can render a row per type without
 * querying for one, and `tests/unit/notification-copy.test.ts` checks the two
 * agree.
 */
export const NOTIFICATION_TYPES = [
  'help.offered',
  'help.accepted',
  'recognition.received',
  'impact.replicated',
  'community.joined',
  'need.nearby',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Channels, in the order they should be offered.
 *
 * Push is last and off by default. It is the only one that can put something
 * on a locked phone, where the person who sees it may not be the person it is
 * for — which is why nothing in the payload carries words. See the payload
 * guard in the migration.
 */
export const NOTIFICATION_CHANNELS = ['in_app', 'email', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/**
 * The channels the preferences screen actually offers.
 *
 * Push is in the vocabulary and in the schema, and it delivers nothing: there
 * is no `push` handler in the service worker and no subscription to send to.
 * Phase 16's rule for that situation is to hide the switch rather than offer
 * one that does nothing — a preference the product ignores is worse than an
 * absent feature, because the person believes they have made a choice.
 *
 * When push ships, it moves back into this list and the note beneath the grid
 * comes out.
 */
export const OFFERED_CHANNELS = ['in_app', 'email'] as const satisfies readonly NotificationChannel[];

export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);

export const CHANNEL_DEFAULTS: Record<NotificationChannel, boolean> = {
  in_app: true,
  email: true,
  push: false,
};

export const notificationPreferenceSchema = z.object({
  notificationType: notificationTypeSchema,
  inApp: z.boolean(),
  email: z.boolean(),
  push: z.boolean(),
  /** How often, as opposed to whether. See `EMAIL_FREQUENCIES`. */
  emailFrequency: emailFrequencySchema,
});

/**
 * The default rate.
 *
 * Immediate, deliberately. A digest is the kinder default for a busy platform
 * and the wrong one for a quiet account: somebody whose first request is
 * answered within the hour should hear about it within the hour, not tomorrow
 * at eight. People who find that too much have a control now.
 */
export const DEFAULT_EMAIL_FREQUENCY: EmailFrequency = 'immediate';

/**
 * Where a notification takes you.
 *
 * Everything a notification says is deliberately vague — the payload holds no
 * words — so the destination is doing the real work: the reader finds out what
 * happened by arriving somewhere that is behind their own session and their
 * own policies.
 */
export function notificationHref(
  type: NotificationType,
  entityId: string | null,
  payload: Record<string, unknown>,
): string {
  const needId = typeof payload.need_id === 'string' ? payload.need_id : null;

  switch (type) {
    case 'help.offered':
    case 'help.accepted':
      return needId ? `/needs/${needId}` : '/needs';
    case 'recognition.received':
      // The consent queue, not the recognition: it is invisible to everyone —
      // including its subject's public profile — until they decide.
      return '/profile';
    case 'impact.replicated':
      return entityId ? `/impact/${entityId}` : '/impact';
    case 'community.joined':
      return '/communities';
    case 'need.nearby':
      return entityId ? `/needs/${entityId}` : '/needs';
    default:
      return '/';
  }
}

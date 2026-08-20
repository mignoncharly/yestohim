import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import de from '@/locales/de.json';
import en from '@/locales/en.json';
import fr from '@/locales/fr.json';
import { LOCALES } from '@/lib/validation/enums';
import {
  CHANNEL_DEFAULTS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
  OFFERED_CHANNELS,
  notificationHref,
} from '@/lib/validation/notification';

/**
 * Notification copy, and the list it is copy for.
 *
 * `notification.ts` says it "mirrors the triggers in
 * `supabase/migrations/*_notifications.sql`" and that
 * `tests/unit/notification-copy.test.ts` "checks the two agree". That file did
 * not exist either. The mirror happens to have been right; nothing was making
 * it stay right.
 *
 * Three things are checked here, in order of what breaks first:
 *
 *   1. Every type the database can emit is a type the application knows about.
 *      A trigger added without touching `NOTIFICATION_TYPES` produces rows
 *      nobody can name, which the preferences screen then cannot turn off.
 *   2. Every known type has a label, a hint and a destination.
 *   3. Nothing in the copy says more than a notification is allowed to say.
 */

const MIGRATIONS = resolve(import.meta.dirname, '../../supabase/migrations');
const CATALOGUES = { de, fr, en } as Record<string, unknown>;

/**
 * The notification types the database actually emits.
 *
 * Every one is written as a literal in a `perform public.notify(...)` call, so
 * the second argument of those calls is the authoritative list. Reading it out
 * of the SQL is what makes this a mirror check rather than a restatement.
 */
function emittedTypes(): string[] {
  const types = new Set<string>();

  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'))) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    for (const match of sql.matchAll(
      /public\.notify\(\s*[^,]+,\s*'([a-z_]+\.[a-z_]+)'/gis,
    )) {
      types.add(match[1]!);
    }
  }

  return [...types].sort();
}

function resolveKey(messages: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, segment) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[segment] : undefined,
      messages,
    );
}

const EMITTED = emittedTypes();

describe('the notification type list', () => {
  it('found the triggers at all', () => {
    expect(EMITTED.length).toBeGreaterThan(0);
  });

  it('names every type the database emits', () => {
    const unknown = EMITTED.filter(
      (type) => !(NOTIFICATION_TYPES as readonly string[]).includes(type),
    );
    expect(unknown, 'a trigger emits a type NOTIFICATION_TYPES does not know').toEqual([]);
  });

  it('emits every type it names', () => {
    const unused = NOTIFICATION_TYPES.filter((type) => !EMITTED.includes(type));
    expect(unused, 'the preferences screen offers a switch for something nothing sends').toEqual(
      [],
    );
  });

  it('keeps the shape the database constraint requires', () => {
    // `notification_preferences_type_format`: lowercase, one dot, no digits.
    const malformed = NOTIFICATION_TYPES.filter((type) => !/^[a-z_]+\.[a-z_]+$/.test(type));
    expect(malformed).toEqual([]);
  });
});

describe('notification copy', () => {
  it.each(LOCALES)('has a label and a hint for every type in %s', (locale) => {
    const missing: string[] = [];

    for (const type of NOTIFICATION_TYPES) {
      const suffix = type.replace('.', '_');
      for (const namespace of ['notifications.types', 'notifications.typeHints']) {
        const key = `${namespace}.${suffix}`;
        if (typeof resolveKey(CATALOGUES[locale], key) !== 'string') missing.push(key);
      }
    }

    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('has a name for every channel it offers in %s', (locale) => {
    const missing = OFFERED_CHANNELS.filter(
      (channel) =>
        typeof resolveKey(CATALOGUES[locale], `notifications.channels.${channel}`) !== 'string',
    );
    expect(missing).toEqual([]);
  });

  /**
   * Push is in the vocabulary and not in the interface. That is a deliberate
   * Phase 16 decision — a switch that delivers nothing is worse than an absent
   * feature — and the copy is expected to be absent with it. If push ships and
   * this fails, the fix is to move it into `OFFERED_CHANNELS`, not to delete
   * this check.
   */
  it('offers no copy for a channel it does not offer', () => {
    const hidden = NOTIFICATION_CHANNELS.filter(
      (channel) => !(OFFERED_CHANNELS as readonly string[]).includes(channel),
    );

    for (const channel of hidden) {
      expect(
        resolveKey(CATALOGUES.de, `notifications.channels.${channel}`),
        `${channel} is hidden but still has copy`,
      ).toBeUndefined();
    }
  });

  it('has a default for every channel', () => {
    expect(Object.keys(CHANNEL_DEFAULTS).sort()).toEqual([...NOTIFICATION_CHANNELS].sort());
  });
});

describe('where a notification takes you', () => {
  it('sends every type somewhere real', () => {
    for (const type of NOTIFICATION_TYPES) {
      const href = notificationHref(type, 'b0000000-0000-4000-8000-000000000001', {});
      expect(href, type).toMatch(/^\/[a-z]/);
    }
  });

  it('never lands on the fallback for a known type', () => {
    // `default: '/'` exists for a type added to the database and not here. A
    // known type reaching it is a missing case, not a design.
    for (const type of NOTIFICATION_TYPES) {
      expect(notificationHref(type, null, {}), type).not.toBe('/');
    }
  });

  it('prefers the request a help notification is about', () => {
    const needId = 'b1000000-0000-4000-8000-000000000002';
    expect(notificationHref('help.offered', 'other-id', { need_id: needId })).toBe(
      `/needs/${needId}`,
    );
    expect(notificationHref('help.accepted', 'other-id', { need_id: needId })).toBe(
      `/needs/${needId}`,
    );
  });

  /**
   * A recognition is invisible to everyone — including the profile it is
   * about — until the person named agrees. So the notification goes to the
   * consent queue and never to the recognition, which does not exist as a
   * readable thing yet.
   */
  it('sends a recognition to the consent queue, not to the recognition', () => {
    const href = notificationHref('recognition.received', 'rec-id', {});
    expect(href).toBe('/profile');
    expect(href).not.toContain('rec-id');
  });

  it('survives a payload with nothing useful in it', () => {
    for (const type of NOTIFICATION_TYPES) {
      expect(() => notificationHref(type, null, { need_id: 42 as unknown as string })).not.toThrow();
    }
  });
});

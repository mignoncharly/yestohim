import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/lib/validation/enums';
import { NOTIFICATION_TYPES } from '@/lib/validation/notification';

/**
 * The email copy, checked against the app's own vocabulary.
 *
 * The sender is a Deno function deployed on its own, so its copy cannot live
 * in `src/locales` — it would drag the Next.js bundle into an Edge Function.
 * The cost of that separation is a catalogue nothing was checking, which is
 * exactly the shape of the defect Phase 16 was cleaning up: a taxonomy the
 * database constrains, rendered through keys nobody verified existed.
 *
 * So the file is read from disk rather than imported. That is deliberate too —
 * an import would be resolved and cached by the bundler, and the point is to
 * assert something about the file the deployment will actually ship.
 */

const MESSAGES_PATH = resolve(
  import.meta.dirname,
  '../../supabase/functions/send-emails/messages.json',
);

interface Copy {
  brand: string;
  greeting: string;
  cta: string;
  footerNote: string;
  preferences: string;
  types: Record<string, { subject: string; body: string }>;
}

const catalogue = JSON.parse(readFileSync(MESSAGES_PATH, 'utf8')) as Record<string, Copy> & {
  _comment?: unknown;
};

const SHELL_KEYS = ['brand', 'greeting', 'cta', 'footerNote', 'preferences'] as const;

describe('email copy', () => {
  it('covers every interface language', () => {
    const languages = Object.keys(catalogue).filter((key) => !key.startsWith('_'));
    expect(languages.sort()).toEqual([...LOCALES].sort());
  });

  it.each(LOCALES)('translates every notification type in %s', (locale) => {
    const types = catalogue[locale]?.types ?? {};
    const missing = NOTIFICATION_TYPES.filter((type) => typeof types[type]?.subject !== 'string');
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('has the surrounding copy in %s', (locale) => {
    const copy = catalogue[locale];
    const missing = SHELL_KEYS.filter((key) => typeof copy?.[key] !== 'string');
    expect(missing).toEqual([]);
  });

  it('has no type the application does not send', () => {
    const declared = new Set<string>(NOTIFICATION_TYPES);
    const extra = Object.keys(catalogue.de?.types ?? {}).filter((type) => !declared.has(type));
    expect(extra).toEqual([]);
  });

  /**
   * The rule an email subject exists under.
   *
   * A subject arrives on a lock screen, in a shared mailbox, on a laptop
   * somebody else is looking at. It may say what *kind* of thing happened and
   * nothing else — no name, no title, no place. There is no way to test that
   * mechanically in general, but there is one thing worth pinning: the subject
   * must not be a template, because a template is where a name gets
   * interpolated in six months by somebody who did not read this comment.
   */
  it.each(LOCALES)('has no interpolation in any %s subject', (locale) => {
    const withPlaceholders = Object.entries(catalogue[locale]?.types ?? {})
      .filter(([, value]) => /[{}]/.test(value.subject) || /[{}]/.test(value.body))
      .map(([type]) => type);

    expect(withPlaceholders).toEqual([]);
  });
});

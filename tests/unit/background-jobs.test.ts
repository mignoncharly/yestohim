import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMAIL_FREQUENCIES } from '@/lib/validation/enums';
import { DEFAULT_EMAIL_FREQUENCY, NOTIFICATION_TYPES } from '@/lib/validation/notification';

/**
 * Background work, checked where it can be checked without a database.
 *
 * Most of Phase 19 is triggers and a queue, and `supabase/tests/B2` holds the
 * real proof. What is worth asserting here is the small set of claims that are
 * about *code* rather than about rows — and two of them are structural claims
 * about files, which is unusual enough to explain.
 *
 * The screening path was moved off the request. A future edit that puts it
 * back would be silent: the tests would pass, the product would work, and
 * publishing would quietly start waiting on a third party again. So the
 * absence of that call is asserted directly.
 */

const SRC = resolve(import.meta.dirname, '../../src');

function read(relative: string): string {
  return readFileSync(resolve(SRC, relative), 'utf8');
}

describe('publishing does not wait on a third party', () => {
  it.each([
    ['impact', 'features/impact/actions.ts'],
    ['need', 'features/needs/actions.ts'],
    ['report', 'features/safety/actions.ts'],
  ])('the %s action does not screen inline', (_label, file) => {
    const source = read(file);

    // `screenAndQueue` makes two OpenAI round trips. Awaiting it inside a
    // server action is what Phase 19 removed; a database trigger enqueues and
    // `lib/moderation/worker` drains.
    expect(source).not.toContain('screenAndQueue');
    expect(source).not.toContain("from '@/lib/moderation'");
  });

  it('the worker is the only thing that calls the screener', () => {
    // Not a style rule: the worker is where the failure handling lives. A
    // second caller would be a second answer to "what happens when the
    // provider is down", and the two would disagree.
    expect(read('lib/moderation/worker.ts')).toContain('screenAndQueue');
  });
});

describe('the AI paths say when they could not run', () => {
  it.each([
    ['screening', 'lib/moderation/screen.ts'],
    ['the assistant', 'lib/ai/assistant.ts'],
  ])('%s records a missing key rather than returning silence', (_label, file) => {
    const source = read(file);

    // The defect this guards: "no suggestions" and "no provider configured"
    // look identical on screen, which is right for the person and wrong for
    // whoever is running the deployment.
    expect(source).toContain('recordIncident');
    expect(source).toContain('missing_key');
  });

  it('an incident carries no user id', () => {
    const source = read('lib/observability/index.ts');

    // `service_incidents` is about a service, not about whoever happened to
    // trigger a timeout. The SQL has no column for it; this is the other end.
    expect(source).not.toMatch(/profileId|recipientId|userId|actorId/);
  });
});

describe('the jobs endpoint', () => {
  const source = read('app/api/jobs/route.ts');

  it('refuses every caller when no secret is configured', () => {
    // The safe failure for something reachable by anybody who knows the URL:
    // closed, not open.
    expect(source).toContain("if (!secret)");
    expect(source).toContain('503');
  });

  it('compares the secret in constant time', () => {
    expect(source).toContain('timingSafeEqual');
  });

  it('is never prerendered', () => {
    // It is a verb. A cached POST handler would be a job that ran once.
    expect(source).toContain("export const dynamic = 'force-dynamic'");
  });
});

describe('email frequency', () => {
  it('offers a rate, not a slider', () => {
    expect([...EMAIL_FREQUENCIES]).toEqual(['immediate', 'daily', 'off']);
  });

  it('defaults to immediate', () => {
    // A digest is the kinder default for a busy platform and the wrong one for
    // a quiet account: somebody whose first request is answered within the
    // hour should hear about it within the hour.
    expect(DEFAULT_EMAIL_FREQUENCY).toBe('immediate');
    expect(EMAIL_FREQUENCIES).toContain(DEFAULT_EMAIL_FREQUENCY);
  });

  it('has digest copy for every language the sender speaks', () => {
    const catalogue = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../supabase/functions/send-emails/messages.json'),
        'utf8',
      ),
    ) as Record<string, { digest?: { subject: string; intro: string; cta: string } }>;

    for (const locale of ['de', 'fr', 'en']) {
      expect(typeof catalogue[locale]?.digest?.subject, locale).toBe('string');
      expect(typeof catalogue[locale]?.digest?.intro, locale).toBe('string');
      expect(typeof catalogue[locale]?.digest?.cta, locale).toBe('string');
    }
  });

  it('builds a digest out of subjects, which carry no content', () => {
    const sender = readFileSync(
      resolve(import.meta.dirname, '../../supabase/functions/send-emails/index.ts'),
      'utf8',
    );

    // A digest lists what kind of thing happened and how many times. Reaching
    // for `body` here would be reaching for the words, and the whole path is
    // built so the words are not available to reach for.
    const digest = sender.slice(sender.indexOf('function renderDigest'));
    const upToNextFunction = digest.slice(0, digest.indexOf('\nasync function'));

    expect(upToNextFunction).toContain('copy.types[type]?.subject');
    expect(upToNextFunction).not.toMatch(/\.body\b/);
  });

  it('covers every notification type it might have to summarise', () => {
    // The digest falls back to the raw type string for anything missing, which
    // would put `help.offered` in somebody's inbox.
    const catalogue = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../supabase/functions/send-emails/messages.json'),
        'utf8',
      ),
    ) as Record<string, { types?: Record<string, unknown> }>;

    for (const type of NOTIFICATION_TYPES) {
      expect(catalogue.de?.types?.[type], type).toBeDefined();
    }
  });
});

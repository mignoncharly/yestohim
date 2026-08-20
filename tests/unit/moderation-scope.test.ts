import { describe, expect, it } from 'vitest';
import {
  REVIEW_THRESHOLD,
  RISK_CATEGORIES,
  mayScreen,
  screeningPayload,
} from '@/lib/moderation/scope';

/**
 * What may be sent to a third-party model.
 *
 * This is the most consequential rule in the moderation feature and the one
 * most likely to be loosened later "just for coverage", so it is tested
 * directly rather than only through the pipeline that uses it.
 *
 * The stories on this platform are about immigration status, health, debt,
 * family courts and children. Sending a private one to an external API is not
 * a safety measure — it is a disclosure of exactly the content somebody marked
 * private, made without their knowledge.
 */
describe('mayScreen', () => {
  it('screens a story that is about to be visible to strangers', () => {
    expect(mayScreen({ visibility: 'public', status: 'published' }, 'publication')).toBe(true);
  });

  it('never screens a private story on publication', () => {
    expect(mayScreen({ visibility: 'private', status: 'published' }, 'publication')).toBe(false);
  });

  it('never screens a community-only story on publication', () => {
    // Sharing something with your neighbours is not publishing it to the
    // internet, and it is not consent to have it read by a third party either.
    expect(mayScreen({ visibility: 'community', status: 'published' }, 'publication')).toBe(
      false,
    );
    expect(mayScreen({ visibility: 'connections', status: 'published' }, 'publication')).toBe(
      false,
    );
  });

  it('never screens a draft', () => {
    expect(mayScreen({ visibility: 'public', status: 'draft' }, 'publication')).toBe(false);
    expect(mayScreen({ visibility: 'public', status: 'archived' }, 'publication')).toBe(false);
  });

  it('screens anything reported, whatever its visibility', () => {
    // A report means a moderator is going to read it regardless. A machine
    // pass first only changes the order things get read in.
    for (const visibility of ['public', 'community', 'connections', 'private'] as const) {
      expect(mayScreen({ visibility, status: 'published' }, 'report')).toBe(true);
      expect(mayScreen({ visibility, status: 'draft' }, 'report')).toBe(true);
    }
  });
});

describe('screeningPayload', () => {
  it('sends the words and nothing else', () => {
    const payload = screeningPayload({ title: 'A homework table', body: 'We opened one.' });
    expect(payload).toBe('A homework table\n\nWe opened one.');
  });

  it('carries no identifiers, because it only ever receives text', () => {
    // The signature takes a title and a body. There is no parameter for an
    // author, a location or an id, so correlating the text with a person is
    // something only this system can do.
    const payload = screeningPayload({ title: null, body: 'Just the words.' });
    expect(payload).toBe('Just the words.');
  });

  it('bounds what leaves, however long the story is', () => {
    expect(screeningPayload({ body: 'x'.repeat(20_000) })).toHaveLength(8_000);
  });
});

describe('the risk vocabulary', () => {
  it('covers the product-specific harms a general classifier does not', () => {
    expect([...RISK_CATEGORIES]).toEqual([
      'scam',
      'fake_charity',
      'exploitation',
      'fake_impact',
      'political_manipulation',
      'discrimination',
    ]);
  });

  it('sets a threshold for asking a person, not for acting', () => {
    // Nothing in the pipeline removes, hides or restricts. The threshold only
    // trades a moderator's time against how much goes unread.
    expect(REVIEW_THRESHOLD).toBeGreaterThan(0.5);
    expect(REVIEW_THRESHOLD).toBeLessThan(1);
  });
});

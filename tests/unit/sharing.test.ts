import { describe, expect, it } from 'vitest';
import { isShareable, shareHeadline, shareUrlFor } from '@/features/sharing/shareable';

/**
 * The shareability rule.
 *
 * `isShareable` decides four things at once — whether a page is indexed,
 * whether it gets an Open Graph payload, whether an OG image is drawn, and
 * whether the share buttons appear. That makes it the single most
 * consequential predicate in the product: a mistake here is cached by search
 * engines and chat apps that this codebase cannot ask to forget.
 */
const published = { visibility: 'public', status: 'published' } as const;

describe('isShareable', () => {
  it('allows a published, public story', () => {
    expect(isShareable(published)).toBe(true);
  });

  it('refuses a draft, however public it claims to be', () => {
    expect(isShareable({ visibility: 'public', status: 'draft' })).toBe(false);
    expect(isShareable({ visibility: 'public', status: 'archived' })).toBe(false);
    expect(isShareable({ visibility: 'public', status: 'removed' })).toBe(false);
  });

  it('refuses anything narrower than public', () => {
    // Community-only and connections-only are not the internet.
    for (const visibility of ['community', 'connections', 'private'] as const) {
      expect(isShareable({ visibility, status: 'published' })).toBe(false);
    }
  });

  it('refuses while a named beneficiary has not yet answered', () => {
    // The page politely omits the name; broadcasting the story anyway would
    // make that politeness meaningless.
    expect(
      isShareable({
        ...published,
        beneficiaries: [
          {
            id: 'b1',
            beneficiaryType: 'family',
            beneficiaryProfileId: 'p1',
            beneficiaryName: 'Mona',
            label: null,
            peopleCount: null,
            isAnonymous: false,
            consentState: 'pending',
          },
        ],
      }),
    ).toBe(false);
  });

  it('allows it once they have agreed', () => {
    expect(
      isShareable({
        ...published,
        beneficiaries: [
          {
            id: 'b1',
            beneficiaryType: 'family',
            beneficiaryProfileId: 'p1',
            beneficiaryName: 'Mona',
            label: null,
            peopleCount: 3,
            isAnonymous: false,
            consentState: 'granted',
          },
        ],
      }),
    ).toBe(true);
  });

  it('allows an anonymous beneficiary, because anonymity is structural', () => {
    // An anonymous row cannot hold an identity — the database refuses it — so
    // the card says "a family" and nobody in particular.
    expect(
      isShareable({
        ...published,
        beneficiaries: [
          {
            id: 'b1',
            beneficiaryType: 'family',
            beneficiaryProfileId: null,
            beneficiaryName: null,
            label: null,
            peopleCount: 4,
            isAnonymous: true,
            consentState: 'not_required',
          },
        ],
      }),
    ).toBe(true);
  });

  it('refuses if any one beneficiary is still waiting', () => {
    expect(
      isShareable({
        ...published,
        beneficiaries: [
          {
            id: 'b1',
            beneficiaryType: 'family',
            beneficiaryProfileId: null,
            beneficiaryName: null,
            label: null,
            peopleCount: 4,
            isAnonymous: true,
            consentState: 'not_required',
          },
          {
            id: 'b2',
            beneficiaryType: 'individual',
            beneficiaryProfileId: 'p2',
            beneficiaryName: 'Ines',
            label: null,
            peopleCount: null,
            isAnonymous: false,
            consentState: 'pending',
          },
        ],
      }),
    ).toBe(false);
  });
});

describe('shareHeadline', () => {
  const labels = { reached: (count: number) => `${count} people were helped` };

  it('leads with the action, not the person', () => {
    // "18 families received school-registration assistance", never
    // "Karl helped 18 families".
    expect(shareHeadline({ title: 'A homework table' }, 18, labels)).toBe(
      '18 people were helped',
    );
  });

  it('falls back to the title when no number was recorded', () => {
    expect(shareHeadline({ title: 'A homework table' }, null, labels)).toBe('A homework table');
    expect(shareHeadline({ title: 'A homework table' }, 0, labels)).toBe('A homework table');
  });

  it('never contains a name of its own accord', () => {
    const headline = shareHeadline({ title: 'A homework table' }, 7, labels);
    expect(headline).not.toMatch(/Karl|by /i);
  });
});

describe('shareUrlFor', () => {
  const url = 'https://example.org/de/impact/abc';
  const text = '18 people were helped';

  it('encodes the destination for every network', () => {
    for (const target of ['whatsapp', 'linkedin', 'facebook', 'x'] as const) {
      const href = shareUrlFor(target, url, text);
      expect(href).toBeTruthy();
      expect(href).toContain(encodeURIComponent(url).slice(0, 20));
    }
  });

  it('sends people to a real endpoint, never a made-up one', () => {
    expect(shareUrlFor('whatsapp', url, text)).toMatch(/^https:\/\/wa\.me\//);
    expect(shareUrlFor('linkedin', url, text)).toMatch(/^https:\/\/www\.linkedin\.com\//);
    expect(shareUrlFor('facebook', url, text)).toMatch(/^https:\/\/www\.facebook\.com\//);
    expect(shareUrlFor('x', url, text)).toMatch(/^https:\/\/x\.com\//);
  });

  it('offers copying for Instagram rather than a button that cannot work', () => {
    // Instagram has no web share endpoint. A button that opened a page which
    // cannot accept the post would be worse than saying so.
    expect(shareUrlFor('copy', url, text)).toBeNull();
  });
});

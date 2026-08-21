import { describe, expect, it } from 'vitest';
import {
  ANONYMOUS_VIEWER,
  canViewProfile,
  canViewRecognition,
  canViewRecord,
  toViewer,
  type Viewer,
} from '@/lib/permissions';
import { COMMUNITY_VISIBILITY_LEVELS, CONNECTION_STATUSES } from '@/lib/validation/enums';

/**
 * The fifth privacy mode, in the mirror.
 *
 * `src/lib/permissions` is not the security boundary — RLS is, and
 * `supabase/tests/B4_connections.sql` holds it. What this file guards is the
 * *agreement* between the two, because a mirror that is wrong in the
 * permissive direction produces a screen that shows something the database
 * would have refused, and then a support conversation about why it vanished.
 *
 * The direction that matters is the closed one. Every case below that expects
 * `false` is a case where being wrong is a disclosure.
 */

const AUTHOR = 'author-id';
const CONNECTED = 'connected-id';
const STRANGER = 'stranger-id';

/** Somebody with a mutual acknowledgement with the author. */
const connectedViewer: Viewer = {
  profileId: CONNECTED,
  communityIds: [],
  moderatedCommunityIds: [],
  connectionIds: [AUTHOR],
};

/** Somebody with no history with anybody. */
const strangerViewer: Viewer = {
  profileId: STRANGER,
  communityIds: [],
  moderatedCommunityIds: [],
  connectionIds: [],
};

const story = {
  authorId: AUTHOR,
  visibility: 'connections' as const,
  status: 'published' as const,
};

describe('connections-only content', () => {
  it('is readable by a connection of the author', () => {
    expect(canViewRecord(connectedViewer, story)).toBe(true);
  });

  it('is not readable by a stranger', () => {
    expect(canViewRecord(strangerViewer, story)).toBe(false);
  });

  it('is not readable signed out', () => {
    expect(canViewRecord(ANONYMOUS_VIEWER, story)).toBe(false);
  });

  /**
   * The mistake this is here to prevent.
   *
   * `connections` means the *author's* connections. A viewer who has
   * connections of their own — just not with this author — must see nothing,
   * and a naive implementation that checked "does the viewer have any
   * connections" would pass every other test in this file.
   */
  it('is not readable by somebody connected to other people', () => {
    const elsewhere: Viewer = {
      profileId: STRANGER,
      communityIds: [],
      moderatedCommunityIds: [],
      connectionIds: ['somebody-else', 'another-person'],
    };

    expect(canViewRecord(elsewhere, story)).toBe(false);
  });

  it('is still readable by its own author', () => {
    const author: Viewer = {
      profileId: AUTHOR,
      communityIds: [],
      moderatedCommunityIds: [],
      connectionIds: [],
    };

    expect(canViewRecord(author, story)).toBe(true);
  });

  it('is not readable while it is a draft, connection or not', () => {
    expect(canViewRecord(connectedViewer, { ...story, status: 'draft' })).toBe(false);
  });

  it('is not readable once deleted', () => {
    expect(canViewRecord(connectedViewer, { ...story, deletedAt: '2026-08-21' })).toBe(false);
  });
});

describe('a connections-only profile', () => {
  const profile = {
    profileId: AUTHOR,
    visibility: 'connections' as const,
    isActive: true,
  };

  it('is visible to a connection', () => {
    expect(canViewProfile(connectedViewer, profile)).toBe(true);
  });

  it('is not visible to a stranger, or signed out', () => {
    expect(canViewProfile(strangerViewer, profile)).toBe(false);
    expect(canViewProfile(ANONYMOUS_VIEWER, profile)).toBe(false);
  });

  it('is not visible once the account stops being active', () => {
    expect(canViewProfile(connectedViewer, { ...profile, isActive: false })).toBe(false);
  });
});

describe('a connections-only recognition', () => {
  const recognition = {
    authorId: AUTHOR,
    recipientProfileId: 'recipient-id',
    visibility: 'connections' as const,
    status: 'published' as const,
    consentState: 'granted' as const,
  };

  it('is visible to a connection of its author', () => {
    expect(canViewRecognition(connectedViewer, recognition)).toBe(true);
  });

  /**
   * Consent is checked before the audience and not instead of it. A
   * connections-only recognition awaiting consent is invisible to the author's
   * connections, exactly as a public one would be.
   */
  it('is invisible while consent is pending, even to a connection', () => {
    expect(
      canViewRecognition(connectedViewer, { ...recognition, consentState: 'pending' }),
    ).toBe(false);
  });

  it('stops being visible the moment consent is withdrawn', () => {
    expect(
      canViewRecognition(connectedViewer, { ...recognition, consentState: 'withdrawn' }),
    ).toBe(false);
  });

  it('is always visible to the person it names', () => {
    const named: Viewer = {
      profileId: 'recipient-id',
      communityIds: [],
      moderatedCommunityIds: [],
      connectionIds: [],
    };

    expect(canViewRecognition(named, { ...recognition, consentState: 'pending' })).toBe(true);
  });

  it('is not visible to a stranger', () => {
    expect(canViewRecognition(strangerViewer, recognition)).toBe(false);
  });
});

describe('building a viewer', () => {
  it('has no connections when signed out', () => {
    expect(toViewer(null)).toBeNull();
  });

  it('defaults to no connections rather than to unknown', () => {
    // The default matters: an omitted argument must fail closed, so a call
    // site that has not been updated hides content rather than leaking it.
    const viewer = toViewer('me', []);
    expect(viewer?.connectionIds).toEqual([]);
    expect(canViewRecord(viewer, story)).toBe(false);
  });

  it('carries the ids it was given', () => {
    expect(toViewer('me', [], [AUTHOR])?.connectionIds).toEqual([AUTHOR]);
  });
});

/**
 * The product claims, in the vocabulary.
 *
 * The database asserts these structurally against the catalogue; these are the
 * same claims where they are easiest to break — by adding a value.
 */
describe('the shape of the vocabulary', () => {
  it('has five connection states, all of them derived', () => {
    expect([...CONNECTION_STATUSES]).toEqual([
      'none',
      'eligible',
      'awaiting_them',
      'awaiting_you',
      'connected',
    ]);
  });

  it('offers a community two audiences, and neither is connections', () => {
    expect([...COMMUNITY_VISIBILITY_LEVELS]).toEqual(['public', 'private']);
    expect(COMMUNITY_VISIBILITY_LEVELS as readonly string[]).not.toContain('connections');
  });

  it('has no state that means "requested"', () => {
    // There is no way to ask for a connection: eligibility comes from a
    // completed interaction. A `requested` or `pending` state would be the
    // first step towards a follow request, which is a follow with manners.
    expect(CONNECTION_STATUSES as readonly string[]).not.toContain('requested');
    expect(CONNECTION_STATUSES as readonly string[]).not.toContain('pending');
    expect(CONNECTION_STATUSES as readonly string[]).not.toContain('following');
  });
});

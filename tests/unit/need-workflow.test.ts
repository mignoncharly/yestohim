import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  HELP_OFFER_TRANSITIONS,
  canTransitionNeed,
  canTransitionOffer,
  needSchema,
  needResolutionSchema,
  offerActionsFor,
} from '@/lib/validation/need';
import { HELP_OFFER_STATUSES } from '@/lib/validation/enums';

const validNeed = {
  title: 'Help understanding the Kita registration forms',
  description: 'I have three weeks to register and I do not know which form goes where.',
  categorySlug: 'education',
  communityId: '',
  audience: 'individual',
  urgency: 'soon',
  isRemote: false,
  city: 'Mainz',
  region: '',
  countryCode: 'DE',
  languageCodes: ['de', 'en'],
  visibility: 'public',
  isAnonymous: true,
};

describe('needSchema', () => {
  it('accepts a complete request', () => {
    expect(needSchema.safeParse(validNeed).success).toBe(true);
  });

  it('treats anonymity and visibility as independent', () => {
    // The combination the product depends on: fully public, still anonymous.
    // A request has to be seen to be answered; the person does not.
    const parsed = needSchema.parse({ ...validNeed, visibility: 'public', isAnonymous: true });
    expect(parsed.visibility).toBe('public');
    expect(parsed.isAnonymous).toBe(true);
  });

  it('requires a community when the request goes to one', () => {
    const result = needSchema.safeParse({ ...validNeed, visibility: 'community' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('need.errors.communityRequired');
  });

  it('requires a city unless the help can be remote', () => {
    const result = needSchema.safeParse({ ...validNeed, city: '', isRemote: false });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('need.errors.locationOrRemote');

    expect(needSchema.safeParse({ ...validNeed, city: '', isRemote: true }).success).toBe(true);
  });

  it('collapses duplicate languages', () => {
    expect(needSchema.parse({ ...validNeed, languageCodes: ['de', 'de'] }).languageCodes).toEqual([
      'de',
    ]);
  });

  it('has no status field — a request always starts open', () => {
    expect(needSchema.parse(validNeed)).not.toHaveProperty('status');
  });
});

describe('help offer transitions', () => {
  it('lets the requester accept, and refuses the helper', () => {
    expect(canTransitionOffer('offered', 'accepted', 'requester')).toBe(true);
    expect(canTransitionOffer('offered', 'accepted', 'helper')).toBe(false);
  });

  it('refuses jumping over the middle of the lifecycle', () => {
    expect(canTransitionOffer('offered', 'completed', 'requester')).toBe(false);
    expect(canTransitionOffer('offered', 'in_progress', 'helper')).toBe(false);
  });

  it('lets a helper withdraw at every live stage', () => {
    // An offer of help that could not be taken back would be a commitment
    // nobody agreed to make.
    for (const from of ['offered', 'accepted', 'in_progress'] as const) {
      expect(canTransitionOffer(from, 'withdrawn', 'helper')).toBe(true);
      expect(canTransitionOffer(from, 'withdrawn', 'requester')).toBe(false);
    }
  });

  it('lets either party record that work started or finished', () => {
    for (const actor of ['helper', 'requester'] as const) {
      expect(canTransitionOffer('accepted', 'in_progress', actor)).toBe(true);
      expect(canTransitionOffer('in_progress', 'completed', actor)).toBe(true);
    }
  });

  it('treats the four endings as terminal', () => {
    for (const terminal of ['declined', 'completed', 'withdrawn', 'cancelled'] as const) {
      expect(offerActionsFor(terminal, 'helper')).toEqual([]);
      expect(offerActionsFor(terminal, 'requester')).toEqual([]);
    }
  });

  it('covers every status in the vocabulary', () => {
    expect(Object.keys(HELP_OFFER_TRANSITIONS).sort()).toEqual([...HELP_OFFER_STATUSES].sort());
  });
});

/**
 * The table above is a copy. The migration is the authority — a trigger
 * refuses anything not listed there — so the two have to agree, and the only
 * honest way to check that from a unit test is to read the SQL.
 */
describe('the transition table matches the database', () => {
  // Whitespace-normalised: the trigger writes some arrows as a multi-line
  // `old.status in (…) and new.status = …`, which no single-line pattern can
  // see.
  const sql = readFileSync('supabase/migrations/20260819120000_help_workflow.sql', 'utf8')
    .replace(/\s+/g, ' ');

  const cases: [string, string, 'helper' | 'requester'][] = [
    ['offered', 'accepted', 'requester'],
    ['offered', 'declined', 'requester'],
    ['offered', 'withdrawn', 'helper'],
    ['accepted', 'in_progress', 'helper'],
    ['accepted', 'cancelled', 'requester'],
    ['in_progress', 'completed', 'requester'],
  ];

  it.each(cases)('%s → %s by the %s is allowed in both', (from, to, actor) => {
    expect(canTransitionOffer(from as never, to as never, actor)).toBe(true);
    // Each arrow is written either as `old.status = 'x'` or as
    // `old.status in (… 'x' …)`, immediately followed by `new.status = 'y'`.
    // Anchoring on that adjacency matters: a looser pattern would happily
    // match an `old.status` from one branch against a `new.status` from
    // another and report agreement that is not there.
    const oldClause = `old\\.status (?:= '${from}'|in \\([^)]*'${from}'[^)]*\\))`;
    expect(sql).toMatch(new RegExp(`${oldClause} and new\\.status = '${to}'`));
  });

  it('never mentions a transition the table calls terminal', () => {
    for (const terminal of ['completed', 'declined', 'cancelled']) {
      expect(sql).not.toMatch(new RegExp(`old\\.status = '${terminal}' and new\\.status`));
    }
  });
});

describe('need transitions', () => {
  it('walks the intended path', () => {
    expect(canTransitionNeed('open', 'in_progress')).toBe(true);
    expect(canTransitionNeed('in_progress', 'resolved')).toBe(true);
  });

  it('allows a closed request to be reopened when help falls through', () => {
    expect(canTransitionNeed('closed', 'open')).toBe(true);
  });

  it('treats resolved and withdrawn as final', () => {
    expect(canTransitionNeed('resolved', 'open')).toBe(false);
    expect(canTransitionNeed('withdrawn', 'open')).toBe(false);
  });
});

describe('needResolutionSchema', () => {
  it('requires the impact story', () => {
    // A resolved Need with nothing attached is exactly where the loop would
    // stop producing evidence, so neither this nor the database allows it.
    expect(
      needResolutionSchema.safeParse({ needId: '11111111-1111-4111-8111-111111111111' }).success,
    ).toBe(false);

    expect(
      needResolutionSchema.safeParse({
        needId: '11111111-1111-4111-8111-111111111111',
        impactId: '22222222-2222-4222-8222-222222222222',
      }).success,
    ).toBe(true);
  });
});

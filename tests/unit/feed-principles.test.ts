import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REACTION_TYPES } from '@/lib/validation/enums';

/**
 * The feed's non-vanity principles, asserted rather than asserted-to.
 *
 * Phase 5's exit criteria ask for "documented non-vanity principles". A comment
 * is not a guarantee: the risk is not that someone disagrees with the principle
 * but that a later change adds an innocuous-looking `order by reaction_count`
 * and nobody notices it crossed the line. These tests read the migration and
 * fail if it does.
 */
const migration = readFileSync(
  'supabase/migrations/20260819130000_activity_feed.sql',
  'utf8',
);

/**
 * The relevance expression, isolated from the surrounding view and stripped of
 * comments — the prose explains the rule, it does not compute anything, and
 * leaving it in makes the word "unlike" look like a Like button.
 */
const relevanceExpression = (() => {
  const start = migration.indexOf('as relevance');
  const opening = migration.lastIndexOf('(\n', start);
  return migration
    .slice(opening, start)
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
})();

describe('feed ranking', () => {
  it('never reads a reaction', () => {
    // The single rule that keeps this from becoming an engagement feed.
    expect(relevanceExpression).not.toMatch(/impact_reactions/);
    expect(relevanceExpression).not.toMatch(/reaction_type/);

    // Three of the four reaction names are unambiguous. `replicated` is not:
    // it also names the `impact.replicated` *event*, which the ranking is
    // allowed to favour — somebody doing the thing again is an action, not
    // applause. `reaction_type` above is what actually rules out the reaction.
    for (const reaction of ['helped_someone', 'inspired_me', 'want_to_help'] as const) {
      expect(relevanceExpression).not.toMatch(new RegExp(reaction));
    }
    expect(REACTION_TYPES).toContain('replicated');
  });

  it('never references any other measure of attention', () => {
    for (const forbidden of [
      'view_count',
      'views',
      'comment_count',
      'follower',
      'popularity',
      'score',
      'trending',
      'likes',
    ]) {
      expect(relevanceExpression.toLowerCase()).not.toContain(forbidden);
    }
  });

  it('is built from the signals the roadmap names', () => {
    // Local relevance, shared interests, impact areas, communities, and Needs.
    expect(relevanceExpression).toMatch(/profile_interests/);
    expect(relevanceExpression).toMatch(/city/);
    expect(relevanceExpression).toMatch(/region/);
    expect(relevanceExpression).toMatch(/is_community_member/);
    expect(relevanceExpression).toMatch(/'need'/);
  });
});

describe('the activity event row', () => {
  const table = (() => {
    const start = migration.indexOf('create table public.activity_events');
    return migration.slice(start, migration.indexOf(');', start));
  })();

  it('carries no content', () => {
    // Content in the event row would mean a second copy of somebody's story
    // living outside the policies that decide who may read it.
    for (const column of ['title', 'body', 'story', 'description', 'excerpt', 'summary']) {
      expect(table).not.toMatch(new RegExp(`^\\s+${column}\\s`, 'm'));
    }
  });

  it('carries no location either, which would be a signal about a private story', () => {
    for (const column of ['city', 'region', 'country_code']) {
      expect(table).not.toMatch(new RegExp(`^\\s+${column}\\s`, 'm'));
    }
  });

  it('records only what happened, to what, by whom, and when', () => {
    for (const column of ['event_type', 'entity_type', 'entity_id', 'actor_id', 'occurred_at']) {
      expect(table).toMatch(new RegExp(`^\\s+${column}\\s`, 'm'));
    }
  });
});

describe('reaction semantics', () => {
  it('keeps the four types distinct in the summary view', () => {
    // "Reaction semantics should be stored explicitly so later analytics can
    // distinguish inspiration, willingness to help, and replication."
    for (const reaction of REACTION_TYPES) {
      expect(migration).toContain(`as ${reaction}`);
    }
  });

  it('exposes no aggregate total', () => {
    const view = migration.slice(
      migration.indexOf('create view public.impact_reaction_summary'),
      migration.indexOf('grant select on public.impact_reaction_summary'),
    );
    expect(view).not.toMatch(/as (total|score|likes|count)\b/);
    // A bare `count(*)` with no `filter` would be exactly that total.
    expect(view).not.toMatch(/count\(\*\)\s+as/);
  });

  it('offers no reaction that means only approval', () => {
    // Every reaction names a consequence or an intention. There is no "like".
    expect([...REACTION_TYPES]).toEqual([
      'helped_someone',
      'inspired_me',
      'want_to_help',
      'replicated',
    ]);
  });
});

describe('local discovery', () => {
  const fn = migration.slice(
    migration.indexOf('create or replace function public.needs_near'),
    migration.length,
  );

  it('matches on city and region only', () => {
    expect(fn).toMatch(/lower\(n\.city\)/);
    expect(fn).toMatch(/lower\(n\.region\)/);
  });

  it('computes no distance, because there is no coordinate to compute one from', () => {
    for (const forbidden of ['earth_distance', 'ST_Distance', 'latitude', 'longitude', 'radius']) {
      expect(fn).not.toContain(forbidden);
    }
  });
});

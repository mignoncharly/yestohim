import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOOTPRINT_DIMENSIONS, YEAR_METRICS } from '@/features/footprint/dimensions';

const MIGRATION = readFileSync('supabase/migrations/20260821100000_footprint.sql', 'utf8');

/**
 * Both comment styles, not just `--`.
 *
 * The block comments in this migration explain at length why there is no
 * streak and why exactly one function is `security definer`. Checking the raw
 * file for those words finds the explanations and fails — which is a test
 * that punishes documenting a decision.
 */
const SQL_WITHOUT_COMMENTS = MIGRATION.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

/**
 * Phase 13 is the phase that accumulates, which makes it the one most likely
 * to produce the score every earlier phase refused. Almost all of the
 * enforcement is in SQL and tested there; what these check is the contract
 * between the two layers, and the prohibitions that are cheapest to break by
 * editing a list in TypeScript.
 */

describe('the footprint contract', () => {
  const emitted = [
    ...SQL_WITHOUT_COMMENTS.matchAll(/select '([a-z_]+)',\s*\(select n from|select '([a-z_]+)',\s*\(select/g),
  ];

  it('the five dimensions the UI renders are the five the function emits', () => {
    for (const dimension of FOOTPRINT_DIMENSIONS) {
      expect(
        SQL_WITHOUT_COMMENTS,
        `impact_footprint() never emits '${dimension}'`,
      ).toContain(`'${dimension}'`);
    }
    expect(FOOTPRINT_DIMENSIONS).toHaveLength(5);
    expect(emitted.length).toBeGreaterThan(0);
  });

  it('declares no total, score, level or rank', () => {
    // The roadmap's own example of what to avoid is `Impact Score: 8,473`.
    // This is the list a well-meaning sixth dimension would join.
    for (const forbidden of ['total', 'score', 'overall', 'rank', 'points', 'level', 'badge']) {
      expect(
        FOOTPRINT_DIMENSIONS as readonly string[],
        `'${forbidden}' became a dimension`,
      ).not.toContain(forbidden);
    }
  });

  it('measures consistency in months rather than a streak', () => {
    // A streak punishes a gap, and the gap is usually somebody's illness, new
    // baby or bad year. The distinction is one word in SQL and the whole
    // difference between a record and a punishment.
    expect(FOOTPRINT_DIMENSIONS as readonly string[]).toContain('consistency');
    expect(FOOTPRINT_DIMENSIONS as readonly string[]).not.toContain('streak');
    expect(SQL_WITHOUT_COMMENTS.toLowerCase()).not.toContain('streak');
    expect(SQL_WITHOUT_COMMENTS).toContain("date_trunc('month'");
  });

  it('gives the dimensions different units, so summing is a category error', () => {
    const units = [...SQL_WITHOUT_COMMENTS.matchAll(/'(people|communities|initiatives|months)'/g)];
    const distinct = new Set(units.map((match) => match[1]));
    expect(distinct.size).toBeGreaterThanOrEqual(4);
  });
});

describe('the year contract', () => {
  it('every metric the UI renders is one the function emits', () => {
    for (const metric of YEAR_METRICS) {
      expect(SQL_WITHOUT_COMMENTS, `year_of_impact() never emits '${metric}'`).toContain(
        `'${metric}'`,
      );
    }
  });

  it('takes no profile id, so no version of it is about somebody else', () => {
    // An annual summary generated about another person is surveillance with a
    // friendly name, and it would arrive as a `p_profile_id` argument added
    // because it seemed symmetrical.
    const signature = SQL_WITHOUT_COMMENTS.match(
      /function public\.year_of_impact\(([^)]*)\)/,
    )?.[1];
    expect(signature).toBeDefined();
    expect(signature).not.toContain('profile');
  });

  it('ranks meaningful stories by what other people did, not by reactions', () => {
    const body = SQL_WITHOUT_COMMENTS.slice(
      SQL_WITHOUT_COMMENTS.indexOf('function public.meaningful_stories'),
      SQL_WITHOUT_COMMENTS.indexOf('create table public.year_shares'),
    );
    expect(body).toContain('confirmed');
    expect(body).toContain('recognitions');
    expect(body).toContain('replications');
    // `impact_reactions` must not appear: a reaction is one tap, and ranking
    // by taps is the engagement feed this product refuses everywhere else.
    expect(body, 'meaningful_stories ranks by reactions').not.toContain('impact_reactions');
  });
});

describe('the shared card', () => {
  const body = SQL_WITHOUT_COMMENTS.slice(
    SQL_WITHOUT_COMMENTS.indexOf('function public.shared_year'),
    SQL_WITHOUT_COMMENTS.indexOf('create index year_shares_token_idx'),
  );

  it('counts only public published stories', () => {
    // The figures on a card a stranger opens are computed from exactly the
    // stories that stranger could already read one by one, so the card adds up
    // what it does not disclose.
    expect(body).toContain("i.visibility = 'public'");
    expect(body).toContain("i.status = 'published'");
  });

  it('returns no title, id or name', () => {
    const returns = body.slice(body.indexOf('returns table'), body.indexOf('language plpgsql'));
    for (const forbidden of ['title', 'story', 'author_id', 'impact_id', 'display_name']) {
      expect(returns, `the shared card can return '${forbidden}'`).not.toContain(forbidden);
    }
    expect(returns).toContain('metric');
    expect(returns).toContain('value');
  });

  it('is the only security definer function in the phase', () => {
    // Everything else is `security invoker`, so the reader's own policies do
    // the work. This one has to be definer — it is opened signed out — which
    // is exactly why it returns figures and nothing else.
    const definers = [...SQL_WITHOUT_COMMENTS.matchAll(/security definer/g)];
    expect(definers).toHaveLength(1);
  });
});

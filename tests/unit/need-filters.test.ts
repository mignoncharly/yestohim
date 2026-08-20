import { describe, expect, it } from 'vitest';
import { filterQuery, hasActiveFilters, readNeedFilters } from '@/lib/validation/filters';

/**
 * Filters that arrive in a URL.
 *
 * A query string is user input that happens to look like configuration, and
 * the failure mode worth guarding is not a crash — it is a filter chip that
 * says "urgent" over a list that is not filtered, because an unrecognised
 * value was quietly dropped somewhere between the URL and the query.
 *
 * The other property tested here is that changing a filter drops the cursor.
 * Carrying a position from one ordering into a different one lands somebody in
 * the middle of results they have never seen the beginning of.
 */
describe('reading filters from a URL', () => {
  it('reads every filter the Need form collects', () => {
    expect(
      readNeedFilters({
        category: 'education',
        city: ' Mainz ',
        region: 'Rheinland-Pfalz',
        language: 'DE',
        urgency: 'urgent',
        remote: 'yes',
      }),
    ).toEqual({
      category: 'education',
      city: 'Mainz',
      region: 'Rheinland-Pfalz',
      language: 'de',
      urgency: 'urgent',
      remote: true,
      cursor: undefined,
    });
  });

  it('drops values that are not in the vocabulary rather than passing them on', () => {
    const filters = readNeedFilters({
      category: 'astrology',
      urgency: 'immediately',
      language: 'deutsch',
    });

    expect(filters.category).toBeUndefined();
    expect(filters.urgency).toBeUndefined();
    expect(filters.language).toBeUndefined();
  });

  it('takes the first of a repeated parameter', () => {
    // Somebody's URL got mangled; that is not a request for two urgencies.
    expect(readNeedFilters({ urgency: ['soon', 'urgent'] }).urgency).toBe('soon');
  });

  /**
   * Remote is tri-state, and that is the whole point of it. "Do not care" and
   * "must not be remote" are different questions, and collapsing them would
   * hide every remote request from anybody who had not asked for one.
   */
  it('keeps "no preference" distinct from "not remote"', () => {
    expect(readNeedFilters({}).remote).toBeUndefined();
    expect(readNeedFilters({ remote: 'no' }).remote).toBe(false);
    expect(readNeedFilters({ remote: 'yes' }).remote).toBe(true);
    expect(readNeedFilters({ remote: 'maybe' }).remote).toBeUndefined();
  });

  it('treats an empty value as absent, not as an empty filter', () => {
    expect(readNeedFilters({ city: '', region: '   ' })).toMatchObject({
      city: undefined,
      region: undefined,
    });
  });

  it('knows when nothing is narrowing the list', () => {
    expect(hasActiveFilters(readNeedFilters({}))).toBe(false);
    expect(hasActiveFilters(readNeedFilters({ cursor: 'abc' }))).toBe(false);
    expect(hasActiveFilters(readNeedFilters({ remote: 'no' }))).toBe(true);
    expect(hasActiveFilters(readNeedFilters({ city: 'Mainz' }))).toBe(true);
  });
});

describe('rebuilding the query string', () => {
  const filters = readNeedFilters({ category: 'education', city: 'Mainz', urgency: 'soon' });

  it('round-trips through a URL unchanged', () => {
    const query = filterQuery(filters);
    const params = Object.fromEntries(new URLSearchParams(query.slice(1)));
    expect(readNeedFilters(params)).toMatchObject({
      category: 'education',
      city: 'Mainz',
      urgency: 'soon',
    });
  });

  it('drops the cursor, so changing a filter restarts the list', () => {
    const withCursor = readNeedFilters({ city: 'Mainz', cursor: 'abc' });
    expect(filterQuery(withCursor)).not.toContain('cursor');
  });

  it('carries the cursor when it is asked to', () => {
    expect(filterQuery(filters, { cursor: 'abc' })).toContain('cursor=abc');
  });

  it('removes a filter when the override is undefined', () => {
    expect(filterQuery(filters, { urgency: undefined })).not.toContain('urgency');
    expect(filterQuery(filters, { urgency: undefined })).toContain('category=education');
  });

  it('is empty when nothing is set, rather than a bare question mark', () => {
    expect(filterQuery(readNeedFilters({}))).toBe('');
  });

  it('escapes a place that needs it', () => {
    const query = filterQuery(readNeedFilters({ city: 'Frankfurt am Main' }));
    expect(query).not.toContain(' ');
    expect(Object.fromEntries(new URLSearchParams(query.slice(1))).city).toBe(
      'Frankfurt am Main',
    );
  });
});

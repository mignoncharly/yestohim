import { describe, expect, it } from 'vitest';
import {
  decodeCursor,
  decodeStringCursor,
  encodeCursor,
  readCursorParam,
  toPage,
} from '@/lib/pagination';

/**
 * Cursors.
 *
 * Two properties matter and neither is obvious from reading the code.
 *
 * The first is that a **malformed cursor means "start at the beginning"**,
 * never an error. These arrive in URLs, which means they arrive truncated by
 * chat clients, altered by hand, and copied out of screenshots — a 500 on any
 * of those is a page somebody cannot open.
 *
 * The second is that the page boundary is decided by an over-fetch. Asking for
 * `limit + 1` and checking whether the extra row came back is what makes "is
 * there more" answerable without a second count against the same policies, and
 * it is off-by-one bait.
 */
describe('cursors', () => {
  it('round-trips the parts it was given', () => {
    expect(decodeCursor(encodeCursor([3, '2026-08-23T10:00:00Z', 42]))).toEqual([
      3,
      '2026-08-23T10:00:00Z',
      42,
    ]);
  });

  it('survives being put in a URL', () => {
    const cursor = encodeCursor(['2026-08-23T10:00:00.123456+00:00']);
    // base64url, so no +, / or = to be mangled by a query string.
    expect(cursor).not.toMatch(/[+/=]/);
    expect(decodeStringCursor(cursor)).toBe('2026-08-23T10:00:00.123456+00:00');
  });

  it.each([
    ['nothing', undefined],
    ['an empty string', ''],
    ['hand-typed rubbish', 'not-a-cursor'],
    ['valid base64 that is not JSON', Buffer.from('hello').toString('base64url')],
    ['JSON that is not an array', Buffer.from('{"a":1}').toString('base64url')],
  ])('treats %s as the beginning', (_label, value) => {
    expect(decodeCursor(value)).toBeNull();
    expect(decodeStringCursor(value)).toBeNull();
  });

  it('reads a cursor out of search params', () => {
    expect(readCursorParam({ cursor: 'abc' })).toBe('abc');
    expect(readCursorParam({ cursor: ['abc', 'def'] })).toBe('abc');
    expect(readCursorParam({})).toBeNull();
  });

  it('ignores an absurdly long one rather than passing it on', () => {
    expect(readCursorParam({ cursor: 'x'.repeat(1_000) })).toBeNull();
  });
});

describe('paging', () => {
  const rows = [1, 2, 3, 4, 5, 6];
  const cursorFor = (row: number) => encodeCursor([row]);

  it('keeps exactly the page when there is more', () => {
    // Six rows fetched for a page of five: five are shown, the sixth only
    // answered "yes, there is more".
    const page = toPage(rows, 5, cursorFor);
    expect(page.items).toEqual([1, 2, 3, 4, 5]);
    expect(decodeCursor(page.nextCursor)).toEqual([5]);
  });

  it('has no next cursor when the extra row did not come back', () => {
    const page = toPage(rows, 6, cursorFor);
    expect(page.items).toEqual(rows);
    expect(page.nextCursor).toBeNull();
  });

  it('handles the exact boundary, which is where this goes wrong', () => {
    // Five rows for a page of five means there is no sixth, so no next page —
    // the off-by-one that produces an empty final page forever.
    const page = toPage([1, 2, 3, 4, 5], 5, cursorFor);
    expect(page.items).toHaveLength(5);
    expect(page.nextCursor).toBeNull();
  });

  it('handles an empty result', () => {
    const page = toPage([], 5, cursorFor);
    expect(page.items).toEqual([]);
    expect(page.nextCursor).toBeNull();
  });

  it('positions the cursor at the last row shown, not the one fetched', () => {
    // Pointing at row 6 would skip row 6 on the next page.
    const page = toPage(rows, 5, cursorFor);
    expect(decodeCursor(page.nextCursor)).not.toEqual([6]);
  });

  it('does not hand back the array it was given', () => {
    const source = [1, 2, 3];
    const page = toPage(source, 5, cursorFor);
    page.items.push(4);
    expect(source).toEqual([1, 2, 3]);
  });
});

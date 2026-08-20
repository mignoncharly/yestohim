/**
 * Keyset pagination.
 *
 * Every list in this product used to stop at a fixed limit with nothing past
 * it — the feed at 30, open requests at 30, communities and notifications at
 * 50. Content beyond that was not slow to reach; it was unreachable.
 *
 * Two decisions are worth stating, because both are product decisions rather
 * than technical ones.
 *
 * **A cursor, not an offset.** The feed is ordered by a computed relevance, so
 * a row written between two page loads shifts every subsequent offset and the
 * reader silently skips items. A cursor carries the exact position of the last
 * thing they saw, so "show more" means what it says.
 *
 * **"Show more", not infinite scroll.** This is the one place a pagination
 * module gets to have an opinion, and it is the roadmap's: a list that
 * replenishes itself as you approach the bottom is designed to make stopping
 * require a decision. The product's whole stance on attention is the other way
 * round, so continuing is the thing that takes a click.
 */

/** A page of results, and where the next one starts. */
export interface Page<T> {
  items: T[];
  /** Null when there is nothing after this page. */
  nextCursor: string | null;
}

export function emptyPage<T>(): Page<T> {
  return { items: [], nextCursor: null };
}

/**
 * Encodes the sort key of the last row on a page.
 *
 * Base64url of JSON: opaque enough that nobody is tempted to construct one by
 * hand, and short enough to sit in a query string. It is deliberately **not**
 * signed or encrypted — it carries a sort position and nothing else, and every
 * query it feeds runs under the reader's own policies. A tampered cursor can
 * move somebody to a different place in a list they were already allowed to
 * read; it cannot show them anything new.
 */
export function encodeCursor(parts: readonly (string | number | null)[]): string {
  return Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url');
}

/**
 * Decodes a cursor, or returns null for anything that is not one.
 *
 * A malformed cursor means "start at the beginning", never an error. It
 * arrives in a URL, which means it arrives truncated by chat clients, altered
 * by hand and copied out of screenshots — and none of those deserve a crash.
 */
export function decodeCursor(value: string | undefined | null): unknown[] | null {
  if (!value) return null;

  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** A cursor whose parts are all strings, which is most of them. */
export function decodeStringCursor(value: string | undefined | null): string | null {
  const parts = decodeCursor(value);
  const first = parts?.[0];
  return typeof first === 'string' ? first : null;
}

/**
 * The cursor out of a `searchParams` object.
 *
 * Length-bounded because it arrives in a URL and a megabyte of base64 in a
 * query string should cost nothing more than being ignored. A repeated
 * parameter collapses to the first: two cursors is a mangled link, not a
 * request for two positions.
 */
export function readCursorParam(
  params: Record<string, string | string[] | undefined>,
  key = 'cursor',
): string | null {
  const value = Array.isArray(params[key]) ? params[key][0] : params[key];
  return typeof value === 'string' && value.length > 0 && value.length <= 512 ? value : null;
}

/**
 * Turns an over-fetched result into a page.
 *
 * The trick is asking for one more row than the page holds: if it comes back,
 * there is a next page, and if it does not, there is not. The alternative — a
 * `count` — is a second query against the same policies for information the
 * reader does not need.
 */
export function toPage<T>(
  rows: readonly T[],
  limit: number,
  cursorFor: (row: T) => string,
): Page<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : [...rows];
  const last = items[items.length - 1];

  return {
    items,
    nextCursor: hasMore && last !== undefined ? cursorFor(last) : null,
  };
}

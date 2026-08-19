import { redirect as nextRedirect } from 'next/navigation';
import { getPathname } from './navigation';
import type { AppLocale } from './routing';

/**
 * A locale-aware redirect that TypeScript knows never returns.
 *
 * next-intl's own `redirect` is typed as returning `void`, so control flow
 * continues past it as far as the compiler is concerned: after
 * `if (!profile) redirect(...)`, `profile` is still possibly null and every
 * guard needs a dead `return` underneath it. Wrapping Next's `redirect`, which
 * is typed `never`, makes the guards read the way they behave.
 */
export function redirectTo(
  locale: string,
  href: string,
  query?: Record<string, string>,
): never {
  const pathname = getPathname({ href, locale: locale as AppLocale });
  const search = query ? new URLSearchParams(query).toString() : '';
  nextRedirect(search ? `${pathname}?${search}` : pathname);
}

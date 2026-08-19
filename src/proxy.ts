import createIntlMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from '@/lib/i18n/routing';
import { updateSession } from '@/lib/supabase/middleware';

const handleI18n = createIntlMiddleware(routing);

/**
 * Next 16's replacement for the `middleware` file convention. Two
 * responsibilities, in this order:
 *
 *  1. Resolve the locale and, when the URL has no language prefix, redirect to
 *     the negotiated one. Doing this first means the Supabase cookies are
 *     written onto the response that is actually returned to the browser.
 *  2. Refresh the auth session so tokens rotate on normal navigation.
 */
export default async function proxy(request: NextRequest) {
  const response = handleI18n(request);
  return updateSession(request, response);
}

export const config = {
  /**
   * Everything except Next internals and static assets. Files with an
   * extension are excluded so `/favicon.ico`, `/manifest.webmanifest` and the
   * future `sitemap.xml` are not rewritten into a locale.
   */
  matcher: ['/((?!api|_next/static|_next/image|.*\..*).*)'],
};

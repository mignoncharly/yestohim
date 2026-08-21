import createIntlMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from '@/lib/i18n/routing';
import { buildCsp, cspHeaderName, NONCE_HEADER } from '@/lib/security/csp';
import { updateSession } from '@/lib/supabase/middleware';

const handleI18n = createIntlMiddleware(routing);

/**
 * Next 16's replacement for the `middleware` file convention. Three
 * responsibilities, in this order:
 *
 *  1. Mint a nonce and put it on the request, so the root layout can read it
 *     back and Next can attach it to its own inline scripts.
 *  2. Resolve the locale and, when the URL has no language prefix, redirect to
 *     the negotiated one. Doing this before the session means the Supabase
 *     cookies are written onto the response that is actually returned.
 *  3. Refresh the auth session so tokens rotate on normal navigation.
 *
 * The Content-Security-Policy is set here rather than in `next.config.ts`
 * because a nonce has to differ on every response and that file's `headers()`
 * runs once, at build time. Everything static stayed there.
 */
export default async function proxy(request: NextRequest) {
  // 128 bits, base64. `crypto` is the Web Crypto global, which is what the
  // Edge runtime has — `node:crypto` is not available here.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp(nonce);

  /*
   * The nonce travels on the *request*, for two different readers.
   *
   * `x-nonce` is for the root layout, which reads it with `headers()` and puts
   * it on the theme script and the Schema.org blocks. The CSP header is for
   * Next itself: it looks for a nonce there and attaches it to the inline
   * scripts it emits for the RSC payload, which is the only reason those are
   * not blocked.
   *
   * Mutating `request.headers` rather than building a new NextRequest is
   * deliberate. next-intl copies whatever headers it is given onto the
   * forwarded request, so this is enough to reach the app — and constructing a
   * `new NextRequest(request, …)` would re-wrap the body of every POST, which
   * is every server action in the product.
   */
  request.headers.set(NONCE_HEADER, nonce);
  request.headers.set('content-security-policy', csp);

  // A redirect from the locale negotiation is returned as-is, with the policy
  // attached: a 307 carries no scripts, but a response without the header is a
  // gap somebody will eventually find a use for.
  const response = handleI18n(request) ?? NextResponse.next({ request });
  response.headers.set(cspHeaderName(), csp);

  return updateSession(request, response);
}

export const config = {
  /**
   * Everything except Next internals and static assets. Files with an
   * extension are excluded so `/favicon.ico`, `/manifest.webmanifest` and
   * `/sitemap.xml` are not rewritten into a locale.
   */
  matcher: ['/((?!api|_next/static|_next/image|.*\\..*).*)'],
};

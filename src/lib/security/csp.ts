import { publicEnv } from '@/lib/env';

/**
 * The Content-Security-Policy.
 *
 * `next.config.ts` has carried five security headers since Phase 1 and a
 * comment saying CSP was deferred "until the set of third-party origins is
 * final (Phase 8/10)". Both shipped. Meanwhile
 * `features/auth/components/google-button.tsx` inlines Google's mark with the
 * note that "the CSP forbids loading it from their CDN" — code written against
 * a header that did not exist.
 *
 * It cannot live in `next.config.ts`, because that file's `headers()` is
 * evaluated once at build time and a nonce has to be different on every
 * response. So it is built here and set in the proxy.
 *
 * ## Why a nonce rather than hashes
 *
 * Two inline scripts have to run: the theme script in `<head>`, which applies
 * a stored preference before the first paint, and the Schema.org blocks on
 * public pages. The first is a constant and could be hashed; the second is
 * generated per story and could not. Next.js also emits inline scripts of its
 * own for the RSC payload, and it attaches the nonce to them automatically
 * when it finds one in the request's CSP header.
 *
 * The cost is real and worth naming: reading a per-request nonce makes the
 * root layout dynamic, so nothing under it can be statically rendered. Most of
 * this product was already dynamic — the shell reads a session cookie — and
 * the pages that were not are a sign-in form and a password reset. That is a
 * cheap trade for a header that actually constrains what can execute.
 *
 * ## `'strict-dynamic'`
 *
 * Next loads its chunks by creating script elements at runtime. Under
 * `'strict-dynamic'` a script that was itself trusted may load more, which is
 * what makes the framework work without allowlisting a CDN. It also means the
 * host allowlist in `script-src` is ignored by browsers that understand it —
 * which is the point: an allowlist of origins is a weaker thing to rely on
 * than "this exact response said so".
 */

/** Where the Supabase project lives, for `connect-src` and `img-src`. */
function supabaseOrigins(): string[] {
  const url = publicEnv.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];

  try {
    const { origin, host, protocol } = new URL(url);
    // Realtime uses a websocket to the same host. Not used today; listing it
    // costs nothing and saves a mystifying failure the day it is.
    const ws = protocol === 'https:' ? `wss://${host}` : `ws://${host}`;
    return [origin, ws];
  } catch {
    return [];
  }
}

export function buildCsp(nonce: string): string {
  const supabase = supabaseOrigins();
  const isProduction = publicEnv.NEXT_PUBLIC_APP_ENV === 'production';

  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],

    [
      'script-src',
      [
        "'self'",
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        // Ignored by browsers that support 'strict-dynamic'; there for the
        // ones that do not, so they fall back to same-origin rather than to
        // nothing at all.
        'https:',
        // Next's development build evaluates code that cannot carry a nonce.
        // Never in production — that is the whole point of this file.
        ...(isProduction ? [] : ["'unsafe-eval'"]),
      ],
    ],

    /*
     * Styles are `unsafe-inline`, deliberately, and this is the one
     * concession here.
     *
     * Next injects `<style>` elements it does not nonce, and React writes
     * `style` attributes for a handful of measured values. Nonce-ing styles
     * would mean either patching the framework or removing every inline style
     * in the product, and the payoff is small: the threat this header exists
     * to stop is script execution. A CSS injection on a page whose scripts are
     * already constrained is a defacement, not a data breach.
     */
    ['style-src', ["'self'", "'unsafe-inline'"]],

    [
      'img-src',
      [
        "'self'",
        // `data:` for the inlined SVG marks; `blob:` for an avatar preview
        // before it is uploaded.
        'data:',
        'blob:',
        ...supabase,
      ],
    ],

    ['font-src', ["'self'", 'data:']],

    // The whole point of the exercise. This product talks to exactly one
    // third party from the browser, and it is its own database.
    ['connect-src', ["'self'", ...supabase]],

    ['media-src', ["'self'", ...supabase]],
    ['worker-src', ["'self'", 'blob:']],
    ['manifest-src', ["'self'"]],

    // Nothing here is meant to be embedded, and nothing here embeds anything.
    ['frame-src', ["'none'"]],
    ['frame-ancestors', ["'none'"]],
    ['object-src', ["'none'"]],

    // Stops an injected `<base>` from re-pointing every relative URL on the
    // page at somewhere else.
    ['base-uri', ["'self'"]],

    // Every form in this product posts to a server action on this origin.
    ['form-action', ["'self'"]],
  ];

  const policy = directives
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');

  // Not in development: the local server is http, and upgrading every request
  // to https there breaks the whole page rather than protecting anything.
  return isProduction ? `${policy}; upgrade-insecure-requests` : policy;
}

/**
 * Which header to set.
 *
 * The roadmap asks for report-only first, "so the real violation set is
 * measured before it is enforced" — which is the right order and the reason
 * this is a switch rather than a decision baked into the code. Set
 * `CSP_REPORT_ONLY=true` to watch, unset it to enforce.
 *
 * Enforcing is the default. A report-only header that nobody ever gets round
 * to turning on is a header that does nothing, and this repository has already
 * been caught having one of those.
 */
export function cspHeaderName(): string {
  return process.env.CSP_REPORT_ONLY === 'true'
    ? 'Content-Security-Policy-Report-Only'
    : 'Content-Security-Policy';
}

/** The header the layout reads the nonce back out of. */
export const NONCE_HEADER = 'x-nonce';

import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/lib/i18n/request.ts');

/**
 * Remote image hosts.
 *
 * Only the configured Supabase Storage origin is allowed. Avatars and (later)
 * impact media are served from there; nothing else may be rendered through
 * `next/image`.
 */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const remotePatterns: NonNullable<NextConfig['images']>['remotePatterns'] = [];

if (supabaseUrl) {
  try {
    const { hostname, protocol } = new URL(supabaseUrl);
    remotePatterns.push({
      protocol: protocol.replace(':', '') as 'http' | 'https',
      hostname,
      pathname: '/storage/v1/object/**',
    });
  } catch {
    // An invalid URL is surfaced by the env validation layer (src/lib/env.ts).
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns,
  },
  /*
   * The static security headers.
   *
   * Content-Security-Policy is *not* here, and cannot be: it carries a nonce
   * that has to differ on every response, and this function runs once at build
   * time. It is set in `src/proxy.ts` from `src/lib/security/csp.ts`.
   *
   * `X-Frame-Options` stays even though the CSP's `frame-ancestors 'none'`
   * supersedes it — the header is understood by things that do not implement
   * CSP, and it costs a line.
   */
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);

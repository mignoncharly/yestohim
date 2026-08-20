import type { MetadataRoute } from 'next';
import { absoluteUrl, publicEnv } from '@/lib/env';

/**
 * Robots.
 *
 * The disallow list is not a privacy mechanism — every one of these paths is
 * already protected by Row Level Security, and a crawler that ignored this
 * file would still see nothing. It is here because a well-behaved crawler
 * should not waste its time, and because a request for help should not turn up
 * in a search result even as a login redirect.
 *
 * `/needs` is on the list deliberately, and it is the entry worth explaining.
 * The roadmap's list of indexable surfaces — impact, communities, initiatives,
 * cities — does not include requests for help, and that omission is right: a
 * Need is the most time-bound and most personal thing here, and a search
 * engine's memory is neither.
 */
export default function robots(): MetadataRoute.Robots {
  // Staging and preview deployments must never compete with production, and
  // must never be indexed at all.
  if (publicEnv.NEXT_PUBLIC_APP_ENV !== 'production') {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          // Requests for help. Answerable today, not searchable forever.
          '/*/needs',
          // Everything behind a session, or about one person.
          '/*/profile',
          '/*/people',
          '/*/notifications',
          '/*/onboarding',
          '/*/heroes',
          '/*/sign-in',
          '/*/sign-up',
          '/*/forgot-password',
          '/*/reset-password',
          '/*/account-deactivated',
          '/*/auth/',
          // Editing surfaces.
          '/*/edit',
        ],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
    host: publicEnv.NEXT_PUBLIC_SITE_URL,
  };
}

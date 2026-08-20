import type { MetadataRoute } from 'next';
import { routing } from '@/lib/i18n/routing';

/**
 * The web manifest.
 *
 * `start_url` carries the default locale because every URL in this product has
 * a language in it — an installed icon that opened an unprefixed path would
 * bounce through a redirect on every launch.
 *
 * Deliberately not localised per install: the manifest is a single document,
 * and next-intl already negotiates the language on first navigation. A person
 * who installs from `/fr` still lands in French, because the app remembers
 * their preferred locale on the profile.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Impact Network',
    short_name: 'Impact',
    description:
      'A network of human impact evidence: needs that find help, help that becomes visible, and good that spreads further.',
    start_url: `/${routing.defaultLocale}`,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fbfaf8',
    theme_color: '#fbfaf8',
    categories: ['social', 'lifestyle'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      // The two things worth putting one tap from the home screen. Asking is
      // first, deliberately: it is the harder thing to start.
      { name: 'Ask for help', url: `/${routing.defaultLocale}/needs/new` },
      { name: 'Document an impact', url: `/${routing.defaultLocale}/impact/new` },
    ],
  };
}

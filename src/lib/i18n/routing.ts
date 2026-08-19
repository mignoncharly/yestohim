import { defineRouting } from 'next-intl/routing';
import { LOCALES } from '@/lib/validation/enums';

/**
 * Locale routing.
 *
 * `localePrefix: 'always'` means every URL carries its language
 * (`/de/...`, `/fr/...`, `/en/...`). This is a deliberate SEO decision: public
 * Impact Stories and community pages (Phase 8) need one canonical URL per
 * language, and an unprefixed default locale makes canonical/alternate
 * handling ambiguous.
 *
 * The default is German because the first launch zone is German-speaking; the
 * browser's `Accept-Language` still wins when it matches a supported locale.
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: 'de',
  localePrefix: 'always',
  localeDetection: true,
});

export type AppLocale = (typeof routing.locales)[number];
